use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DubbingOptions {
    pub video_path: String,
    pub output_path: Option<String>,
    pub asr_model: String,
    pub source_lang: Option<String>,
    pub translate_backend: String,
    pub tts_backend: String,
    pub voice: String,
    pub bg_volume: f64,
    pub duck: bool,
}

#[derive(Debug, Clone, Serialize)]
struct StagePayload {
    step: u32,
    total: u32,
    id: String,
    label: String,
}

fn find_project_root() -> Result<PathBuf, String> {
    if let Ok(override_root) = std::env::var("KHMER_DUBBING_ROOT") {
        let candidate = PathBuf::from(override_root);
        if candidate.join("pipeline").join("run_all.py").is_file() {
            return Ok(candidate);
        }
    }

    let mut search_bases = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        search_bases.push(cwd);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            search_bases.push(parent.to_path_buf());
        }
    }

    for base in search_bases {
        let mut cursor: Option<&Path> = Some(base.as_path());
        for _ in 0..6 {
            let Some(dir) = cursor else { break };
            if dir.join("pipeline").join("run_all.py").is_file() {
                return Ok(dir.to_path_buf());
            }
            cursor = dir.parent();
        }
    }

    Err("Could not locate project root containing pipeline/run_all.py".to_string())
}

fn find_python_executable(project_root: &Path) -> String {
    let win_venv = project_root.join(".venv").join("Scripts").join("python.exe");
    if win_venv.is_file() {
        return win_venv.to_string_lossy().into_owned();
    }
    let unix_venv = project_root.join(".venv").join("bin").join("python");
    if unix_venv.is_file() {
        return unix_venv.to_string_lossy().into_owned();
    }
    "python".to_string()
}

fn build_pipeline_args(options: &DubbingOptions) -> Vec<String> {
    let mut args = vec![
        "-u".to_string(),
        "-m".to_string(),
        "pipeline.run_all".to_string(),
        options.video_path.clone(),
        "--asr-model".to_string(),
        options.asr_model.clone(),
        "--translate-backend".to_string(),
        options.translate_backend.clone(),
        "--tts-backend".to_string(),
        options.tts_backend.clone(),
        "--voice".to_string(),
        options.voice.clone(),
        "--bg-volume".to_string(),
        format!("{:.2}", options.bg_volume),
        "--progress-json".to_string(),
    ];

    if let Some(out) = &options.output_path {
        if !out.trim().is_empty() {
            args.push("-o".to_string());
            args.push(out.clone());
        }
    }
    if let Some(lang) = &options.source_lang {
        if !lang.trim().is_empty() {
            args.push("--source-lang".to_string());
            args.push(lang.clone());
        }
    }
    if options.duck {
        args.push("--duck".to_string());
    }
    args
}

fn execute_pipeline(app: AppHandle, options: DubbingOptions) -> Result<String, String> {
    let root = find_project_root()?;
    let python = find_python_executable(&root);
    let args = build_pipeline_args(&options);

    let mut child = Command::new(&python)
        .args(&args)
        .current_dir(&root)
        .env("PYTHONIOENCODING", "utf-8")
        .env("PYTHONUTF8", "1")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to start Python ({python}): {e}"))?;

    let stdout = child.stdout.take().ok_or("Failed to capture stdout")?;
    let stderr = child.stderr.take().ok_or("Failed to capture stderr")?;

    let app_err = app.clone();
    let stderr_handle = std::thread::spawn(move || -> Vec<String> {
        let mut lines = Vec::new();
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            let _ = app_err.emit("pipeline-log", &line);
            lines.push(line);
        }
        lines
    });

    let mut finished_path: Option<String> = None;
    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&line) {
            match val.get("event").and_then(|v| v.as_str()) {
                Some("stage") => {
                    let payload = StagePayload {
                        step: val.get("step").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
                        total: val.get("total").and_then(|v| v.as_u64()).unwrap_or(4) as u32,
                        id: val.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                        label: val.get("label").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    };
                    let _ = app.emit("pipeline-stage", payload);
                    continue;
                }
                Some("done") => {
                    if let Some(p) = val.get("output_video").and_then(|v| v.as_str()) {
                        finished_path = Some(p.to_string());
                    }
                    continue;
                }
                _ => {}
            }
        }
        let _ = app.emit("pipeline-log", &line);
    }

    let stderr_lines = stderr_handle.join().unwrap_or_default();
    let status = child
        .wait()
        .map_err(|e| format!("Failed waiting for Python process: {e}"))?;

    if !status.success() {
        let tail = stderr_lines
            .into_iter()
            .rev()
            .take(8)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect::<Vec<_>>()
            .join("\n");
        return Err(if tail.is_empty() {
            format!("Pipeline exited with status {status}")
        } else {
            tail
        });
    }

    finished_path.ok_or_else(|| "Pipeline finished without returning output video path".to_string())
}

#[tauri::command]
async fn run_dubbing_pipeline(
    app: AppHandle,
    options: DubbingOptions,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || execute_pipeline(app, options))
        .await
        .map_err(|e| format!("Worker task panicked: {e}"))?
}

#[tauri::command]
fn reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(format!("/select,{path}"))
            .spawn()
            .map_err(|e| format!("Failed to open Explorer: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Explorer reveal is only implemented on Windows".to_string())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            run_dubbing_pipeline,
            reveal_in_explorer
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
