use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use tauri::{AppHandle, Emitter, Manager};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn default_dub_volume() -> f64 {
    1.0
}

fn default_sub_font_size() -> u32 {
    20
}

fn default_sub_margin_v() -> u32 {
    28
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DubbingOptions {
    pub video_path: String,
    pub output_path: Option<String>,
    pub mode: Option<String>,
    pub translated_json_path: Option<String>,
    pub asr_model: String,
    pub source_lang: Option<String>,
    pub diarize: bool,
    pub num_speakers: Option<u32>,
    pub translate_backend: String,
    #[serde(default)]
    pub glossary: Option<serde_json::Value>,
    #[serde(default)]
    pub llm_config: Option<serde_json::Value>,
    pub tts_backend: String,
    pub voice: String,
    pub speaker_voices: Option<serde_json::Value>,
    pub bg_volume: f64,
    pub duck: bool,
    #[serde(default)]
    pub remove_vocals: bool,
    #[serde(default = "default_dub_volume")]
    pub dub_volume: f64,
    #[serde(default)]
    pub normalize_dub: bool,
    pub subtitle_format: Option<String>,
    pub dual_subtitles: bool,
    pub burn_subtitles: bool,
    #[serde(default = "default_sub_font_size")]
    pub subtitle_font_size: u32,
    #[serde(default = "default_sub_margin_v")]
    pub subtitle_margin_v: u32,
    #[serde(default = "default_true")]
    pub fit_gaps: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PipelineResult {
    pub output_video: Option<String>,
    pub translated_json: Option<String>,
    pub subtitles_path: Option<String>,
    pub segments: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewResult {
    pub wav_path: String,
    pub duration: f64,
    pub tempo: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchPreviewItemResult {
    pub index: usize,
    pub duration: f64,
    pub tempo: f64,
    pub cached: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RetranslateResult {
    pub translated_json: String,
    pub backend: String,
    pub source_language: String,
    pub target_language: String,
    pub segments: serde_json::Value,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WaveformResult {
    pub media: String,
    pub duration: f64,
    pub bins: usize,
    pub peaks: Vec<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MixPreviewResult {
    pub output_wav: String,
    pub duration: f64,
    pub segment_count: u32,
    pub cache_hits: u32,
    pub max_drift_sec: f64,
    pub tts_backend: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub update_available: bool,
    pub current_version: String,
    pub latest_version: String,
    pub tag_name: String,
    pub release_url: String,
    pub download_url: String,
    pub asset_name: String,
    pub asset_size: u64,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize)]
struct StagePayload {
    step: u32,
    total: u32,
    id: String,
    label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvStatus {
    pub python_ok: bool,
    pub python_path: String,
    pub ffmpeg_ok: bool,
    pub pipeline_ok: bool,
    pub project_root: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderVideoItem {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
}

fn find_project_root(app: Option<&AppHandle>) -> Result<PathBuf, String> {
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

    if let Some(handle) = app {
        if let Ok(res_dir) = handle.path().resource_dir() {
            if res_dir.join("pipeline").join("run_all.py").is_file() {
                return Ok(res_dir);
            }
        }
    }

    Err("Could not locate project root containing pipeline/run_all.py".to_string())
}

fn find_python_executable(project_root: &Path, app: Option<&AppHandle>) -> String {
    if let Ok(override_py) = std::env::var("KHMER_DUBBING_PYTHON") {
        if !override_py.trim().is_empty() {
            return override_py;
        }
    }

    let root_bundled = project_root.join("runtime").join("python").join("python.exe");
    if root_bundled.is_file() {
        return root_bundled.to_string_lossy().into_owned();
    }

    if let Some(handle) = app {
        if let Ok(res_dir) = handle.path().resource_dir() {
            let res_bundled = res_dir.join("runtime").join("python").join("python.exe");
            if res_bundled.is_file() {
                return res_bundled.to_string_lossy().into_owned();
            }
        }
    }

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

fn find_ffmpeg_dir(project_root: &Path, app: Option<&AppHandle>) -> Option<PathBuf> {
    let root_bin = project_root.join("runtime").join("ffmpeg").join("bin");
    if root_bin.join("ffmpeg.exe").is_file() {
        return Some(root_bin);
    }
    if let Some(handle) = app {
        if let Ok(res_dir) = handle.path().resource_dir() {
            let res_bin = res_dir.join("runtime").join("ffmpeg").join("bin");
            if res_bin.join("ffmpeg.exe").is_file() {
                return Some(res_bin);
            }
        }
    }
    None
}

fn build_augmented_path(extra_dir: Option<&Path>) -> std::ffi::OsString {
    let current = std::env::var_os("PATH").unwrap_or_default();
    let Some(dir) = extra_dir else {
        return current;
    };
    let mut paths = vec![dir.to_path_buf()];
    paths.extend(std::env::split_paths(&current));
    std::env::join_paths(paths).unwrap_or(current)
}

fn build_pipeline_args(options: &DubbingOptions) -> Vec<String> {
    let mode = options.mode.as_deref().unwrap_or("full");
    let mut args = vec![
        "-u".to_string(),
        "-m".to_string(),
        "pipeline.run_all".to_string(),
        options.video_path.clone(),
        "--mode".to_string(),
        mode.to_string(),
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
    if let Some(tpath) = &options.translated_json_path {
        if !tpath.trim().is_empty() {
            args.push("--translated-json".to_string());
            args.push(tpath.clone());
        }
    }
    if let Some(lang) = &options.source_lang {
        if !lang.trim().is_empty() {
            args.push("--source-lang".to_string());
            args.push(lang.clone());
        }
    }
    if options.diarize {
        args.push("--diarize".to_string());
        if let Some(count) = options.num_speakers {
            if count > 0 {
                args.push("--num-speakers".to_string());
                args.push(count.to_string());
            }
        }
    }
    if let Some(sv) = &options.speaker_voices {
        args.push("--speaker-voices".to_string());
        args.push(sv.to_string());
    }
    if let Some(gloss) = &options.glossary {
        args.push("--glossary".to_string());
        args.push(gloss.to_string());
    }
    if options.duck {
        args.push("--duck".to_string());
    }
    if options.remove_vocals {
        args.push("--remove-vocals".to_string());
    }
    if (options.dub_volume - 1.0).abs() > 0.001 {
        args.push("--dub-volume".to_string());
        args.push(format!("{:.2}", options.dub_volume));
    }
    if options.normalize_dub {
        args.push("--normalize-dub".to_string());
    }
    if options.fit_gaps {
        args.push("--fit-gaps".to_string());
    } else {
        args.push("--no-fit-gaps".to_string());
    }
    if let Some(sub_fmt) = &options.subtitle_format {
        if sub_fmt == "srt" || sub_fmt == "vtt" {
            args.push("--export-subtitles".to_string());
            args.push(sub_fmt.clone());
        }
    }
    if options.dual_subtitles {
        args.push("--dual-subtitles".to_string());
    }
    if options.burn_subtitles {
        args.push("--burn-subtitles".to_string());
        args.push("--subtitle-font-size".to_string());
        args.push(options.subtitle_font_size.to_string());
        args.push("--subtitle-margin-v".to_string());
        args.push(options.subtitle_margin_v.to_string());
    }
    args
}

fn execute_pipeline(app: AppHandle, options: DubbingOptions) -> Result<PipelineResult, String> {
    let root = find_project_root(Some(&app))?;
    let python = find_python_executable(&root, Some(&app));
    let ffmpeg_dir = find_ffmpeg_dir(&root, Some(&app));
    let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());
    let mode = options.mode.clone().unwrap_or_else(|| "full".to_string());
    let args = build_pipeline_args(&options);

    let mut cmd = Command::new(&python);
    cmd.args(&args)
        .current_dir(&root)
        .env("PYTHONIOENCODING", "utf-8")
        .env("PYTHONUTF8", "1")
        .env("PYTHONPATH", &root)
        .env("PATH", &augmented_path)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    if let Ok(data_dir) = app.path().app_local_data_dir() {
        cmd.env("KHMER_DUBBING_MODELS_DIR", data_dir.join("models").join("diarization"));
    }
    if let Some(llm_cfg) = &options.llm_config {
        let serialized = serde_json::to_string(llm_cfg)
            .map_err(|e| format!("Failed to serialize LLM config: {e}"))?;
        cmd.env("KHMER_DUB_LLM_CONFIG", serialized);
    }

    let mut child = cmd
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

    let mut output_video: Option<String> = None;
    let mut translated_json: Option<String> = None;
    let mut subtitles_path: Option<String> = None;
    let mut segments: Option<serde_json::Value> = None;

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
                Some("prepared") => {
                    translated_json = val
                        .get("translated_json")
                        .and_then(|v| v.as_str())
                        .map(str::to_string);
                    segments = val.get("segments").cloned();
                    continue;
                }
                Some("done") => {
                    output_video = val
                        .get("output_video")
                        .and_then(|v| v.as_str())
                        .map(str::to_string);
                    subtitles_path = val
                        .get("subtitles_path")
                        .and_then(|v| v.as_str())
                        .map(str::to_string);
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

    if mode == "prepare" && translated_json.is_none() {
        return Err("Prepare mode finished without returning translated_json path".to_string());
    }
    if mode != "prepare" && output_video.is_none() {
        return Err("Pipeline finished without returning output video path".to_string());
    }

    Ok(PipelineResult {
        output_video,
        translated_json,
        subtitles_path,
        segments,
    })
}

#[tauri::command]
fn check_environment(app: AppHandle) -> EnvStatus {
    let root = find_project_root(Some(&app));
    let (pipeline_ok, project_root_str, python_path, ffmpeg_dir) = match root {
        Ok(dir) => {
            let py = find_python_executable(&dir, Some(&app));
            let ff = find_ffmpeg_dir(&dir, Some(&app));
            (true, dir.to_string_lossy().into_owned(), py, ff)
        }
        Err(_) => (false, String::new(), "python".to_string(), None),
    };

    let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());

    let mut py_cmd = Command::new(&python_path);
    py_cmd
        .arg("-c")
        .arg("import faster_whisper, edge_tts")
        .env("PATH", &augmented_path);
    #[cfg(target_os = "windows")]
    py_cmd.creation_flags(CREATE_NO_WINDOW);
    let python_ok = py_cmd.output().map(|o| o.status.success()).unwrap_or(false);

    let mut ff_cmd = Command::new("ffmpeg");
    ff_cmd.arg("-version").env("PATH", &augmented_path);
    #[cfg(target_os = "windows")]
    ff_cmd.creation_flags(CREATE_NO_WINDOW);
    let ffmpeg_ok = ff_cmd.output().map(|o| o.status.success()).unwrap_or(false);

    EnvStatus {
        python_ok,
        python_path,
        ffmpeg_ok,
        pipeline_ok,
        project_root: project_root_str,
    }
}

#[tauri::command]
async fn run_dubbing_pipeline(
    app: AppHandle,
    options: DubbingOptions,
) -> Result<PipelineResult, String> {
    tauri::async_runtime::spawn_blocking(move || execute_pipeline(app, options))
        .await
        .map_err(|e| format!("Worker task panicked: {e}"))?
}

#[tauri::command]
fn save_translated_segments(path: String, segments: serde_json::Value) -> Result<(), String> {
    let raw = std::fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read '{path}': {e}"))?;
    let mut payload: serde_json::Value = serde_json::from_str(&raw)
        .map_err(|e| format!("Invalid JSON in '{path}': {e}"))?;
    let obj = payload
        .as_object_mut()
        .ok_or_else(|| "Translated JSON root must be an object".to_string())?;
    obj.insert("segments".to_string(), segments);

    let serialized = serde_json::to_string_pretty(&payload)
        .map_err(|e| format!("Failed to serialize JSON: {e}"))?;
    std::fs::write(&path, format!("{serialized}\n"))
        .map_err(|e| format!("Failed to write '{path}': {e}"))
}

#[tauri::command]
fn load_translated_json(path: String) -> Result<serde_json::Value, String> {
    let raw = std::fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read '{path}': {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Invalid JSON in '{path}': {e}"))
}

#[tauri::command]
fn export_subtitles_file(
    app: AppHandle,
    translated_json_path: String,
    output_path: String,
    format: String,
    dual: bool,
) -> Result<String, String> {
    let root = find_project_root(Some(&app))?;
    let python = find_python_executable(&root, Some(&app));
    let mut args = vec![
        "-u".to_string(),
        "-m".to_string(),
        "pipeline.subtitles".to_string(),
        translated_json_path,
        "-o".to_string(),
        output_path.clone(),
        "--format".to_string(),
        format,
    ];
    if dual {
        args.push("--dual".to_string());
    }

    let mut cmd = Command::new(&python);
    cmd.args(&args)
        .current_dir(&root)
        .env("PYTHONIOENCODING", "utf-8")
        .env("PYTHONUTF8", "1")
        .env("PYTHONPATH", &root);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd
        .output()
        .map_err(|e| format!("Failed to run subtitle export ({python}): {e}"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() {
            format!("Subtitle export exited with status {}", out.status)
        } else {
            err
        });
    }
    Ok(output_path)
}

#[tauri::command]
async fn preview_segment_tts(
    app: AppHandle,
    text: String,
    slot_duration: f64,
    backend: String,
    voice: String,
    rate: Option<i32>,
    pitch: Option<i32>,
) -> Result<PreviewResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = find_project_root(Some(&app))?;
        let python = find_python_executable(&root, Some(&app));
        let ffmpeg_dir = find_ffmpeg_dir(&root, Some(&app));
        let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());

        let tmp_dir = std::env::temp_dir();
        if let Ok(entries) = std::fs::read_dir(&tmp_dir) {
            for entry in entries.flatten() {
                if let Some(name) = entry.file_name().to_str() {
                    if name.starts_with("khmer_dubbing_preview_") && name.ends_with(".wav") {
                        let _ = std::fs::remove_file(entry.path());
                    }
                }
            }
        }

        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let out_wav = tmp_dir.join(format!("khmer_dubbing_preview_{stamp}.wav"));

        let mut args = vec![
            "-u".to_string(),
            "-m".to_string(),
            "pipeline.preview_tts".to_string(),
            "--text".to_string(),
            text,
            "-o".to_string(),
            out_wav.to_string_lossy().into_owned(),
            "--slot-duration".to_string(),
            format!("{:.3}", slot_duration.max(0.0)),
            "--backend".to_string(),
            backend,
            "--voice".to_string(),
            voice,
            "--json".to_string(),
        ];
        if let Some(r) = rate.filter(|v| *v != 0) {
            args.push("--rate".to_string());
            args.push(r.to_string());
        }
        if let Some(p) = pitch.filter(|v| *v != 0) {
            args.push("--pitch".to_string());
            args.push(p.to_string());
        }

        let mut cmd = Command::new(&python);
        cmd.args(&args)
            .current_dir(&root)
            .env("PYTHONIOENCODING", "utf-8")
            .env("PYTHONUTF8", "1")
            .env("PYTHONPATH", &root)
            .env("PATH", &augmented_path);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let out = cmd
            .output()
            .map_err(|e| format!("Failed to start Python preview ({python}): {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                format!("Preview exited with status {}", out.status)
            } else {
                err
            });
        }

        let stdout = String::from_utf8_lossy(&out.stdout);
        let parsed: serde_json::Value = serde_json::from_str(stdout.trim())
            .map_err(|e| format!("Invalid preview JSON: {e}"))?;

        Ok(PreviewResult {
            wav_path: parsed
                .get("output_wav")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_else(|| out_wav.to_string_lossy().into_owned()),
            duration: parsed
                .get("final_tts_duration")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0),
            tempo: parsed.get("tempo").and_then(|v| v.as_f64()).unwrap_or(1.0),
        })
    })
    .await
    .map_err(|e| format!("Preview task panicked: {e}"))?
}

#[tauri::command]
async fn preview_segments_batch(
    app: AppHandle,
    items: Vec<serde_json::Value>,
    backend: String,
    voice: String,
) -> Result<Vec<BatchPreviewItemResult>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if items.is_empty() {
            return Ok(Vec::new());
        }
        let root = find_project_root(Some(&app))?;
        let python = find_python_executable(&root, Some(&app));
        let ffmpeg_dir = find_ffmpeg_dir(&root, Some(&app));
        let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());

        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let batch_path = std::env::temp_dir().join(format!("khmer_dub_preview_batch_{stamp}.json"));
        let serialized = serde_json::to_string(&items)
            .map_err(|e| format!("Failed to serialize preview batch: {e}"))?;
        std::fs::write(&batch_path, serialized)
            .map_err(|e| format!("Failed to write preview batch JSON: {e}"))?;

        let args = vec![
            "-u".to_string(),
            "-m".to_string(),
            "pipeline.preview_tts".to_string(),
            "--batch-json".to_string(),
            batch_path.to_string_lossy().into_owned(),
            "--backend".to_string(),
            backend,
            "--voice".to_string(),
            voice,
            "--json".to_string(),
        ];

        let mut cmd = Command::new(&python);
        cmd.args(&args)
            .current_dir(&root)
            .env("PYTHONIOENCODING", "utf-8")
            .env("PYTHONUTF8", "1")
            .env("PYTHONPATH", &root)
            .env("PATH", &augmented_path);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let out = cmd.output();
        let _ = std::fs::remove_file(&batch_path);
        let out = out.map_err(|e| format!("Failed to run batch preview ({python}): {e}"))?;

        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                format!("Batch preview exited with status {}", out.status)
            } else {
                err
            });
        }

        let stdout = String::from_utf8_lossy(&out.stdout);
        let parsed: serde_json::Value = serde_json::from_str(stdout.trim())
            .map_err(|e| format!("Invalid batch preview JSON: {e}"))?;
        let arr = parsed
            .get("items")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        Ok(arr
            .into_iter()
            .filter_map(|item| {
                Some(BatchPreviewItemResult {
                    index: item.get("index")?.as_u64()? as usize,
                    duration: item.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0),
                    tempo: item.get("tempo").and_then(|v| v.as_f64()).unwrap_or(1.0),
                    cached: item.get("cached").and_then(|v| v.as_bool()).unwrap_or(false),
                })
            })
            .collect())
    })
    .await
    .map_err(|e| format!("Batch preview task panicked: {e}"))?
}

#[tauri::command]
async fn retranslate_segments(
    app: AppHandle,
    translated_json: String,
    backend: String,
    source_lang: Option<String>,
    glossary: Option<serde_json::Value>,
    llm_config: Option<serde_json::Value>,
    indices: Option<Vec<usize>>,
) -> Result<RetranslateResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = find_project_root(Some(&app))?;
        let python = find_python_executable(&root, Some(&app));
        let ffmpeg_dir = find_ffmpeg_dir(&root, Some(&app));
        let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());

        let mut args = vec![
            "-u".to_string(),
            "-m".to_string(),
            "pipeline.retranslate".to_string(),
            "--translated-json".to_string(),
            translated_json.clone(),
            "--backend".to_string(),
            backend.clone(),
            "--json".to_string(),
        ];

        if let Some(lang) = source_lang
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty() && *s != "auto")
        {
            args.push("--source-lang".to_string());
            args.push(lang.to_string());
        }

        if let Some(glossary_val) = glossary {
            let glossary_json = serde_json::to_string(&glossary_val)
                .map_err(|e| format!("Failed to serialize glossary JSON: {e}"))?;
            args.push("--glossary".to_string());
            args.push(glossary_json);
        }

        if let Some(idxs) = indices.filter(|v| !v.is_empty()) {
            let joined = idxs
                .iter()
                .map(|i| i.to_string())
                .collect::<Vec<_>>()
                .join(",");
            args.push("--indices".to_string());
            args.push(joined);
        }

        let mut cmd = Command::new(&python);
        cmd.args(&args)
            .current_dir(&root)
            .env("PYTHONIOENCODING", "utf-8")
            .env("PYTHONUTF8", "1")
            .env("PYTHONPATH", &root)
            .env("PATH", &augmented_path);
        if let Some(llm_cfg) = llm_config {
            let serialized = serde_json::to_string(&llm_cfg)
                .map_err(|e| format!("Failed to serialize LLM config: {e}"))?;
            cmd.env("KHMER_DUB_LLM_CONFIG", serialized);
        }
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let out = cmd
            .output()
            .map_err(|e| format!("Failed to run re-translate ({python}): {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                format!("Re-translate exited with status {}", out.status)
            } else {
                err
            });
        }

        let stdout = String::from_utf8_lossy(&out.stdout);
        let parsed: serde_json::Value = serde_json::from_str(stdout.trim())
            .map_err(|e| format!("Invalid re-translate JSON: {e}"))?;

        Ok(RetranslateResult {
            translated_json: parsed
                .get("translated_json")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or(translated_json),
            backend: parsed
                .get("backend")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or(backend),
            source_language: parsed
                .get("source_language")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_else(|| "en".to_string()),
            target_language: parsed
                .get("target_language")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_else(|| "km".to_string()),
            segments: parsed
                .get("segments")
                .cloned()
                .unwrap_or_else(|| serde_json::Value::Array(Vec::new())),
        })
    })
    .await
    .map_err(|e| format!("Re-translate task panicked: {e}"))?
}

#[tauri::command]
async fn extract_waveform(
    app: AppHandle,
    media_path: String,
    bins: Option<usize>,
) -> Result<WaveformResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = find_project_root(Some(&app))?;
        let python = find_python_executable(&root, Some(&app));
        let ffmpeg_dir = find_ffmpeg_dir(&root, Some(&app));
        let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());
        let resolved_bins = bins.unwrap_or(360).clamp(40, 1200);

        let args = vec![
            "-u".to_string(),
            "-m".to_string(),
            "pipeline.waveform".to_string(),
            media_path.clone(),
            "--bins".to_string(),
            resolved_bins.to_string(),
            "--json".to_string(),
        ];

        let mut cmd = Command::new(&python);
        cmd.args(&args)
            .current_dir(&root)
            .env("PYTHONIOENCODING", "utf-8")
            .env("PYTHONUTF8", "1")
            .env("PYTHONPATH", &root)
            .env("PATH", &augmented_path);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let out = cmd
            .output()
            .map_err(|e| format!("Failed to extract waveform ({python}): {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                format!("Waveform extraction exited with status {}", out.status)
            } else {
                err
            });
        }

        let stdout = String::from_utf8_lossy(&out.stdout);
        let parsed: serde_json::Value = serde_json::from_str(stdout.trim())
            .map_err(|e| format!("Invalid waveform JSON: {e}"))?;

        let peaks = parsed
            .get("peaks")
            .and_then(|v| v.as_array())
            .map(|arr| arr.iter().filter_map(|n| n.as_f64()).collect())
            .unwrap_or_default();

        Ok(WaveformResult {
            media: parsed
                .get("media")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or(media_path),
            duration: parsed
                .get("duration")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0),
            bins: parsed
                .get("bins")
                .and_then(|v| v.as_u64())
                .map(|n| n as usize)
                .unwrap_or(resolved_bins),
            peaks,
        })
    })
    .await
    .map_err(|e| format!("Waveform task panicked: {e}"))?
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MixPreviewOptions {
    pub video_path: String,
    pub translated_json: String,
    pub tts_backend: String,
    pub voice: String,
    pub speaker_voices: Option<serde_json::Value>,
    pub bg_volume: f64,
    pub duck: bool,
    #[serde(default)]
    pub remove_vocals: bool,
    #[serde(default = "default_dub_volume")]
    pub dub_volume: f64,
    #[serde(default)]
    pub normalize_dub: bool,
    #[serde(default = "default_true")]
    pub fit_gaps: bool,
}

#[tauri::command]
async fn preview_dub_mix(
    app: AppHandle,
    options: MixPreviewOptions,
) -> Result<MixPreviewResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = find_project_root(Some(&app))?;
        let python = find_python_executable(&root, Some(&app));
        let ffmpeg_dir = find_ffmpeg_dir(&root, Some(&app));
        let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());

        let tmp_dir = std::env::temp_dir();
        if let Ok(entries) = std::fs::read_dir(&tmp_dir) {
            for entry in entries.flatten() {
                if let Some(name) = entry.file_name().to_str() {
                    if name.starts_with("khmer_dub_mix_preview_") && name.ends_with(".wav") {
                        let _ = std::fs::remove_file(entry.path());
                    }
                }
            }
        }
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let out_wav = tmp_dir.join(format!("khmer_dub_mix_preview_{stamp}.wav"));

        let mut args = vec![
            "-u".to_string(),
            "-m".to_string(),
            "pipeline.preview_mix".to_string(),
            "--video".to_string(),
            options.video_path,
            "--translated-json".to_string(),
            options.translated_json,
            "-o".to_string(),
            out_wav.to_string_lossy().into_owned(),
            "--tts-backend".to_string(),
            options.tts_backend.clone(),
            "--voice".to_string(),
            options.voice,
            "--bg-volume".to_string(),
            format!("{:.2}", options.bg_volume),
            "--dub-volume".to_string(),
            format!("{:.2}", options.dub_volume),
            "--json".to_string(),
        ];
        if let Some(sv) = options.speaker_voices {
            args.push("--speaker-voices".to_string());
            args.push(sv.to_string());
        }
        if options.duck {
            args.push("--duck".to_string());
        }
        if options.remove_vocals {
            args.push("--remove-vocals".to_string());
        }
        if options.normalize_dub {
            args.push("--normalize-dub".to_string());
        }
        if options.fit_gaps {
            args.push("--fit-gaps".to_string());
        } else {
            args.push("--no-fit-gaps".to_string());
        }

        let mut cmd = Command::new(&python);
        cmd.args(&args)
            .current_dir(&root)
            .env("PYTHONIOENCODING", "utf-8")
            .env("PYTHONUTF8", "1")
            .env("PYTHONPATH", &root)
            .env("PATH", &augmented_path);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let out = cmd
            .output()
            .map_err(|e| format!("Failed to render mix preview ({python}): {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                format!("Mix preview exited with status {}", out.status)
            } else {
                err
            });
        }

        let stdout = String::from_utf8_lossy(&out.stdout);
        let parsed: serde_json::Value = serde_json::from_str(stdout.trim())
            .map_err(|e| format!("Invalid mix preview JSON: {e}"))?;

        Ok(MixPreviewResult {
            output_wav: parsed
                .get("output_wav")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_else(|| out_wav.to_string_lossy().into_owned()),
            duration: parsed
                .get("duration")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0),
            segment_count: parsed
                .get("segment_count")
                .and_then(|v| v.as_u64())
                .map(|n| n as u32)
                .unwrap_or(0),
            cache_hits: parsed
                .get("cache_hits")
                .and_then(|v| v.as_u64())
                .map(|n| n as u32)
                .unwrap_or(0),
            max_drift_sec: parsed
                .get("max_drift_sec")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0),
            tts_backend: parsed
                .get("tts_backend")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or(options.tts_backend),
        })
    })
    .await
    .map_err(|e| format!("Mix preview task panicked: {e}"))?
}

#[tauri::command]
fn list_folder_videos(folder_path: String) -> Result<Vec<FolderVideoItem>, String> {
    let dir = Path::new(&folder_path);
    if !dir.is_dir() {
        return Err(format!("Folder does not exist: '{folder_path}'"));
    }

    let entries = std::fs::read_dir(dir)
        .map_err(|e| format!("Failed to read folder '{folder_path}': {e}"))?;

    let mut videos = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase());
        let Some(ext_str) = ext else {
            continue;
        };
        if !matches!(ext_str.as_str(), "mp4" | "mov" | "mkv" | "avi" | "webm") {
            continue;
        }
        let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
        if stem.ends_with("_dubbed_km") {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
        videos.push(FolderVideoItem {
            path: path.to_string_lossy().into_owned(),
            name,
            size_bytes,
        });
    }

    videos.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(videos)
}

#[tauri::command]
async fn check_for_updates(app: AppHandle) -> Result<UpdateInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = find_project_root(Some(&app))?;
        let python = find_python_executable(&root, Some(&app));
        let ffmpeg_dir = find_ffmpeg_dir(&root, Some(&app));
        let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());
        let current_ver = env!("CARGO_PKG_VERSION").to_string();

        let mut cmd = Command::new(&python);
        cmd.args([
            "-u",
            "-m",
            "pipeline.updater",
            "check",
            "--current-version",
            &current_ver,
            "--json",
        ])
        .current_dir(&root)
        .env("PYTHONIOENCODING", "utf-8")
        .env("PYTHONUTF8", "1")
        .env("PYTHONPATH", &root)
        .env("PATH", &augmented_path);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let out = cmd
            .output()
            .map_err(|e| format!("Failed to run update check ({python}): {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                format!("Update check exited with status {}", out.status)
            } else {
                err
            });
        }

        let stdout = String::from_utf8_lossy(&out.stdout);
        let parsed: serde_json::Value = serde_json::from_str(stdout.trim())
            .map_err(|e| format!("Invalid update check JSON: {e}"))?;

        Ok(UpdateInfo {
            update_available: parsed
                .get("update_available")
                .and_then(|v| v.as_bool())
                .unwrap_or(false),
            current_version: parsed
                .get("current_version")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or(current_ver),
            latest_version: parsed
                .get("latest_version")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_default(),
            tag_name: parsed
                .get("tag_name")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_default(),
            release_url: parsed
                .get("release_url")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_default(),
            download_url: parsed
                .get("download_url")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_default(),
            asset_name: parsed
                .get("asset_name")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_default(),
            asset_size: parsed
                .get("asset_size")
                .and_then(|v| v.as_u64())
                .unwrap_or(0),
            notes: parsed
                .get("notes")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_default(),
        })
    })
    .await
    .map_err(|e| format!("Update check task panicked: {e}"))?
}

#[tauri::command]
async fn download_and_launch_update(
    app: AppHandle,
    url: String,
    filename: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = find_project_root(Some(&app))?;
        let python = find_python_executable(&root, Some(&app));
        let ffmpeg_dir = find_ffmpeg_dir(&root, Some(&app));
        let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());

        let mut args = vec![
            "-u".to_string(),
            "-m".to_string(),
            "pipeline.updater".to_string(),
            "download".to_string(),
            "--url".to_string(),
            url,
            "--json".to_string(),
        ];
        if let Some(fname) = filename.filter(|s| !s.trim().is_empty()) {
            args.push("--filename".to_string());
            args.push(fname);
        }

        let mut cmd = Command::new(&python);
        cmd.args(&args)
            .current_dir(&root)
            .env("PYTHONIOENCODING", "utf-8")
            .env("PYTHONUTF8", "1")
            .env("PYTHONPATH", &root)
            .env("PATH", &augmented_path);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let out = cmd
            .output()
            .map_err(|e| format!("Failed to download update ({python}): {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                format!("Update download exited with status {}", out.status)
            } else {
                err
            });
        }

        let stdout = String::from_utf8_lossy(&out.stdout);
        let parsed: serde_json::Value = serde_json::from_str(stdout.trim())
            .map_err(|e| format!("Invalid download JSON: {e}"))?;
        let installer_path = parsed
            .get("installer_path")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "Updater did not return installer_path".to_string())?
            .to_string();

        Command::new(&installer_path)
            .spawn()
            .map_err(|e| format!("Failed to launch update installer '{installer_path}': {e}"))?;

        Ok(installer_path)
    })
    .await
    .map_err(|e| format!("Update download task panicked: {e}"))?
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
            check_environment,
            run_dubbing_pipeline,
            save_translated_segments,
            load_translated_json,
            export_subtitles_file,
            preview_segment_tts,
            preview_segments_batch,
            preview_dub_mix,
            retranslate_segments,
            extract_waveform,
            list_folder_videos,
            check_for_updates,
            download_and_launch_update,
            reveal_in_explorer
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
