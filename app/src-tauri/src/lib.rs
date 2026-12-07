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

fn default_sub_position() -> String {
    "bottom".to_string()
}

fn default_asr_backend() -> String {
    "local".to_string()
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DubbingOptions {
    pub video_path: String,
    pub output_path: Option<String>,
    pub mode: Option<String>,
    pub translated_json_path: Option<String>,
    #[serde(default = "default_asr_backend")]
    pub asr_backend: String,
    pub asr_model: String,
    #[serde(default)]
    pub asr_base_url: Option<String>,
    #[serde(default)]
    pub asr_config: Option<serde_json::Value>,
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
    #[serde(default)]
    pub subtitle_box: bool,
    #[serde(default = "default_sub_position")]
    pub subtitle_position: String,
    #[serde(default)]
    pub subtitle_style: Option<String>,
    #[serde(default)]
    pub blur_region: Option<serde_json::Value>,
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
    pub speaker_genders: Option<serde_json::Value>,
    pub speaker_pitches: Option<serde_json::Value>,
    pub qc: Option<serde_json::Value>,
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
pub struct EmbeddedSubtitleStream {
    pub stream_index: usize,
    pub codec_name: String,
    pub language: String,
    pub title: String,
    pub is_text: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleImportResult {
    pub translated_json: String,
    pub mode: String,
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
    pub python_found: bool,
    pub python_path: String,
    pub runtime_mode: String,
    pub ffmpeg_ok: bool,
    pub ffprobe_ok: bool,
    pub pipeline_ok: bool,
    pub project_root: String,
    pub missing_packages: Vec<String>,
    pub setup_hint: String,
    pub gpu_name: String,
    pub cuda_ok: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupEvent {
    pub step: String,
    pub message: String,
    pub done: bool,
    pub ok: bool,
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

fn user_runtime_dir(app: Option<&AppHandle>) -> Option<PathBuf> {
    app.and_then(|handle| handle.path().app_local_data_dir().ok())
        .map(|dir| dir.join("runtime"))
}

fn bundled_python_path(base_dir: &Path) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        base_dir.join("runtime").join("python").join("python.exe")
    }
    #[cfg(not(target_os = "windows"))]
    {
        let py3 = base_dir
            .join("runtime")
            .join("python")
            .join("bin")
            .join("python3");
        if py3.is_file() {
            py3
        } else {
            base_dir
                .join("runtime")
                .join("python")
                .join("bin")
                .join("python")
        }
    }
}

fn venv_python_path(venv_dir: &Path) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        venv_dir.join("Scripts").join("python.exe")
    }
    #[cfg(not(target_os = "windows"))]
    {
        venv_dir.join("bin").join("python")
    }
}

fn find_python_executable(project_root: &Path, app: Option<&AppHandle>) -> String {
    if let Ok(override_py) = std::env::var("KHMER_DUBBING_PYTHON") {
        if !override_py.trim().is_empty() {
            return override_py;
        }
    }

    let root_bundled = bundled_python_path(project_root);
    if root_bundled.is_file() {
        return root_bundled.to_string_lossy().into_owned();
    }

    if let Some(handle) = app {
        if let Ok(res_dir) = handle.path().resource_dir() {
            let res_bundled = bundled_python_path(&res_dir);
            if res_bundled.is_file() {
                return res_bundled.to_string_lossy().into_owned();
            }
        }
    }

    let local_venv = venv_python_path(&project_root.join(".venv"));
    if local_venv.is_file() {
        return local_venv.to_string_lossy().into_owned();
    }

    if let Some(rt_dir) = user_runtime_dir(app) {
        let appdata_py = venv_python_path(&rt_dir.join(".venv"));
        if appdata_py.is_file() {
            return appdata_py.to_string_lossy().into_owned();
        }
    }

    #[cfg(target_os = "windows")]
    {
        "python".to_string()
    }
    #[cfg(not(target_os = "windows"))]
    {
        "python3".to_string()
    }
}

fn detect_runtime_mode(project_root: &Path, app: Option<&AppHandle>, python_path: &str) -> String {
    let py = Path::new(python_path);
    if py == bundled_python_path(project_root) {
        return "bundled".to_string();
    }
    if let Some(handle) = app {
        if let Ok(res_dir) = handle.path().resource_dir() {
            if py == bundled_python_path(&res_dir) {
                return "bundled".to_string();
            }
        }
    }
    if let Some(rt_dir) = user_runtime_dir(app) {
        if py == venv_python_path(&rt_dir.join(".venv")) {
            return "appdata".to_string();
        }
    }
    if py == venv_python_path(&project_root.join(".venv")) {
        return "venv".to_string();
    }
    "system".to_string()
}

fn find_ffmpeg_dir(project_root: &Path, app: Option<&AppHandle>) -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    const FFMPEG_BIN: &str = "ffmpeg.exe";
    #[cfg(not(target_os = "windows"))]
    const FFMPEG_BIN: &str = "ffmpeg";

    let root_bin = project_root.join("runtime").join("ffmpeg").join("bin");
    if root_bin.join(FFMPEG_BIN).is_file() {
        return Some(root_bin);
    }
    if let Some(handle) = app {
        if let Ok(res_dir) = handle.path().resource_dir() {
            let res_bin = res_dir.join("runtime").join("ffmpeg").join("bin");
            if res_bin.join(FFMPEG_BIN).is_file() {
                return Some(res_bin);
            }
        }
    }
    if let Some(rt_dir) = user_runtime_dir(app) {
        let appdata_bin = rt_dir.join("ffmpeg").join("bin");
        if appdata_bin.join(FFMPEG_BIN).is_file() {
            return Some(appdata_bin);
        }
    }
    #[cfg(target_os = "windows")]
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let winget_links = PathBuf::from(local_app_data)
            .join("Microsoft")
            .join("WinGet")
            .join("Links");
        if winget_links.join("ffmpeg.exe").is_file() {
            return Some(winget_links);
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
    let asr_backend = if options.asr_backend.trim().is_empty() {
        "local".to_string()
    } else {
        options.asr_backend.trim().to_string()
    };
    let mut args = vec![
        "-u".to_string(),
        "-m".to_string(),
        "pipeline.run_all".to_string(),
        options.video_path.clone(),
        "--mode".to_string(),
        mode.to_string(),
        "--asr-backend".to_string(),
        asr_backend,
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

    if !options.asr_model.trim().is_empty() {
        args.push("--asr-model".to_string());
        args.push(options.asr_model.trim().to_string());
    }
    if let Some(base_url) = &options.asr_base_url {
        if !base_url.trim().is_empty() {
            args.push("--asr-base-url".to_string());
            args.push(base_url.trim().to_string());
        }
    }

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
        if options.subtitle_box {
            args.push("--subtitle-box".to_string());
        }
        if options.subtitle_position == "top" {
            args.push("--subtitle-position".to_string());
            args.push("top".to_string());
        }
        if let Some(ref style) = options.subtitle_style {
            let trimmed = style.trim();
            if trimmed == "capcut" || trimmed == "karaoke" || trimmed == "classic" {
                args.push("--subtitle-style".to_string());
                args.push(trimmed.to_string());
            }
        }
    }
    if let Some(ref region) = options.blur_region {
        let enabled = region
            .get("enabled")
            .and_then(|v| v.as_bool())
            .unwrap_or(true);
        if enabled {
            if let Ok(serialized) = serde_json::to_string(region) {
                args.push("--blur-region".to_string());
                args.push(serialized);
            }
        }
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

    let mut cmd = python_command(&python);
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
    if let Some(asr_cfg) = &options.asr_config {
        let serialized = serde_json::to_string(asr_cfg)
            .map_err(|e| format!("Failed to serialize ASR config: {e}"))?;
        cmd.env("KHMER_DUB_ASR_CONFIG", serialized);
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
    let mut speaker_genders: Option<serde_json::Value> = None;
    let mut speaker_pitches: Option<serde_json::Value> = None;
    let mut qc: Option<serde_json::Value> = None;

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
                    speaker_genders = val.get("speaker_genders").cloned();
                    speaker_pitches = val.get("speaker_pitches").cloned();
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
                    qc = val.get("qc").cloned();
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
        let tail = if let Some(err_idx) = stderr_lines
            .iter()
            .rposition(|line| line.trim_start().starts_with("Error:"))
        {
            stderr_lines[err_idx..].join("\n")
        } else {
            stderr_lines
                .into_iter()
                .rev()
                .take(8)
                .collect::<Vec<_>>()
                .into_iter()
                .rev()
                .collect::<Vec<_>>()
                .join("\n")
        };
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
        speaker_genders,
        speaker_pitches,
        qc,
    })
}

const ENV_PACKAGE_CHECK_CODE: &str = "import ctypes, importlib.util, json, sys\npkgs=['faster_whisper','ctranslate2','deep_translator','edge_tts','gtts','httpx','torch','transformers','sentencepiece','audioread','audio_separator']\nmissing=[p for p in pkgs if importlib.util.find_spec(p) is None]\nct2_cuda=False\ntry:\n from pipeline.device import get_ctranslate2_cuda_count\n ct2_cuda=get_ctranslate2_cuda_count()>0\nexcept Exception:\n try:\n  import ctranslate2\n  ct2_cuda=ctranslate2.get_cuda_device_count()>0\n  if ct2_cuda and sys.platform=='win32':\n   try:\n    ctypes.WinDLL('cublas64_12.dll')\n   except OSError:\n    ct2_cuda=False\n except Exception:\n  pass\ntorch_cuda=False\nif not ct2_cuda:\n try:\n  import torch\n  torch_cuda=bool(torch.cuda.is_available())\n except Exception:\n  pass\nprint(json.dumps({'missing':missing,'cuda':ct2_cuda or torch_cuda}))";
const CORE_REQUIRED_PACKAGES: [&str; 5] = [
    "faster_whisper",
    "deep_translator",
    "edge_tts",
    "gtts",
    "httpx",
];

fn detect_nvidia_gpu_name(augmented_path: &std::ffi::OsStr) -> String {
    let mut cmd = Command::new("nvidia-smi");
    cmd.args(["--query-gpu=name", "--format=csv,noheader"])
        .env("PATH", augmented_path);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    match cmd.output() {
        Ok(out) if out.status.success() => String::from_utf8_lossy(&out.stdout)
            .lines()
            .map(str::trim)
            .find(|s| !s.is_empty())
            .unwrap_or("")
            .to_string(),
        _ => String::new(),
    }
}

fn inspect_environment(app: Option<&AppHandle>) -> EnvStatus {
    let root = find_project_root(app);
    let (pipeline_ok, project_root_str, python_path, runtime_mode, ffmpeg_dir) = match &root {
        Ok(dir) => {
            let py = find_python_executable(dir, app);
            let mode = detect_runtime_mode(dir, app, &py);
            let ff = find_ffmpeg_dir(dir, app);
            (true, dir.to_string_lossy().into_owned(), py, mode, ff)
        }
        Err(_) => (
            false,
            String::new(),
            "python".to_string(),
            "system".to_string(),
            None,
        ),
    };

    let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());
    let gpu_name = detect_nvidia_gpu_name(&augmented_path);

    let mut py_cmd = python_command(&python_path);
    py_cmd
        .arg("-c")
        .arg(ENV_PACKAGE_CHECK_CODE)
        .env("PATH", &augmented_path);
    if !project_root_str.is_empty() {
        py_cmd.env("PYTHONPATH", &project_root_str);
    }
    #[cfg(target_os = "windows")]
    py_cmd.creation_flags(CREATE_NO_WINDOW);

    let (python_found, missing_packages, cuda_ok) = match py_cmd.output() {
        Ok(out) if out.status.success() => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(stdout.trim()) {
                let missing = parsed
                    .get("missing")
                    .and_then(|v| serde_json::from_value::<Vec<String>>(v.clone()).ok())
                    .unwrap_or_default();
                let cuda = parsed.get("cuda").and_then(|v| v.as_bool()).unwrap_or(false);
                (true, missing, cuda)
            } else {
                (true, vec![], false)
            }
        }
        _ => (
            false,
            CORE_REQUIRED_PACKAGES
                .iter()
                .map(|s| (*s).to_string())
                .collect(),
            false,
        ),
    };

    let python_ok = python_found
        && !missing_packages
            .iter()
            .any(|pkg| CORE_REQUIRED_PACKAGES.contains(&pkg.as_str()));

    let mut ff_cmd = Command::new("ffmpeg");
    ff_cmd.arg("-version").env("PATH", &augmented_path);
    #[cfg(target_os = "windows")]
    ff_cmd.creation_flags(CREATE_NO_WINDOW);
    let ffmpeg_ok = ff_cmd.output().map(|o| o.status.success()).unwrap_or(false);

    let mut fp_cmd = Command::new("ffprobe");
    fp_cmd.arg("-version").env("PATH", &augmented_path);
    #[cfg(target_os = "windows")]
    fp_cmd.creation_flags(CREATE_NO_WINDOW);
    let ffprobe_ok = fp_cmd.output().map(|o| o.status.success()).unwrap_or(false);

    let setup_hint = if !pipeline_ok {
        "Pipeline scripts folder was not found next to the app.".to_string()
    } else if !python_found {
        "No Python runtime found. Install Python 3.11+ or click Install / Repair Python Packages."
            .to_string()
    } else if !python_ok {
        format!(
            "Missing required Python packages: {}.",
            missing_packages.join(", ")
        )
    } else if !ffmpeg_ok {
        "FFmpeg binary was not found on PATH or runtime/ffmpeg.".to_string()
    } else if !missing_packages.is_empty() {
        format!(
            "Core pipeline ready. Optional packages not installed: {}.",
            missing_packages.join(", ")
        )
    } else if !gpu_name.is_empty() && !cuda_ok {
        format!(
            "Runtime ready on CPU. NVIDIA GPU ({gpu_name}) detected—enable CUDA acceleration for faster Whisper/NLLB/TTS."
        )
    } else if cuda_ok {
        format!(
            "All runtime dependencies ready with CUDA acceleration ({}).",
            if gpu_name.is_empty() { "NVIDIA GPU" } else { gpu_name.as_str() }
        )
    } else {
        "All core and optional runtime dependencies are ready.".to_string()
    };

    EnvStatus {
        python_ok,
        python_found,
        python_path,
        runtime_mode,
        ffmpeg_ok,
        ffprobe_ok,
        pipeline_ok,
        project_root: project_root_str,
        missing_packages,
        setup_hint,
        gpu_name,
        cuda_ok,
    }
}

fn emit_setup_progress(app: &AppHandle, step: &str, message: impl Into<String>, done: bool, ok: bool) {
    let msg = message.into();
    let _ = app.emit("pipeline-log", &msg);
    let _ = app.emit(
        "setup-progress",
        SetupEvent {
            step: step.to_string(),
            message: msg,
            done,
            ok,
        },
    );
}

fn run_logged_command(
    app: &AppHandle,
    step: &str,
    program: &str,
    args: &[&str],
    cwd: Option<&Path>,
    augmented_path: Option<&std::ffi::OsStr>,
) -> Result<(), String> {
    let mut cmd = Command::new(program);
    cmd.env_remove("PYTHONHOME")
        .env_remove("PYTHONPATH")
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(dir) = cwd {
        cmd.current_dir(dir);
    }
    if let Some(path_env) = augmented_path {
        cmd.env("PATH", path_env);
    }
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start '{program}': {e}"))?;

    let stderr = child.stderr.take();
    let err_handle = std::thread::spawn(move || {
        let mut lines = Vec::new();
        if let Some(err_stream) = stderr {
            for line in BufReader::new(err_stream).lines().map_while(Result::ok) {
                lines.push(line);
            }
        }
        lines
    });

    if let Some(stdout) = child.stdout.take() {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if !trimmed.is_empty() {
                emit_setup_progress(app, step, trimmed, false, true);
            }
        }
    }

    let status = child
        .wait()
        .map_err(|e| format!("Failed waiting on '{program}': {e}"))?;
    let err_lines = err_handle.join().unwrap_or_default();
    for line in &err_lines {
        let trimmed = line.trim();
        if !trimmed.is_empty() {
            emit_setup_progress(app, step, trimmed, false, status.success());
        }
    }

    if !status.success() {
        let tail = err_lines
            .into_iter()
            .rev()
            .take(4)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect::<Vec<_>>()
            .join("\n");
        return Err(if tail.is_empty() {
            format!("'{program}' exited with status {status}")
        } else {
            tail
        });
    }
    Ok(())
}

fn probe_python_minor(prog: &str, prefix: &[&str]) -> Option<(u32, u32)> {
    let mut cmd = python_command(prog);
    cmd.args(prefix)
        .arg("-c")
        .arg("import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')");
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let mut parts = text.trim().split('.');
    let major = parts.next()?.parse::<u32>().ok()?;
    let minor = parts.next()?.parse::<u32>().ok()?;
    Some((major, minor))
}

fn find_system_python_cmd() -> Option<(String, Vec<&'static str>)> {
    // Prefer Python 3.11-3.13 where all ML wheels (torch, scipy, ctranslate2) are prebuilt.
    let candidates: [(&str, Vec<&'static str>); 9] = [
        ("python3.12", vec![]),
        ("python3.11", vec![]),
        ("python3.13", vec![]),
        ("py", vec!["-3.12"]),
        ("py", vec!["-3.11"]),
        ("py", vec!["-3.13"]),
        ("python3", vec![]),
        ("python", vec![]),
        ("py", vec!["-3"]),
    ];
    let mut fallback: Option<(String, Vec<&'static str>)> = None;
    for (prog, prefix) in candidates {
        if let Some((major, minor)) = probe_python_minor(prog, &prefix) {
            if major == 3 && (11..=13).contains(&minor) {
                return Some((prog.to_string(), prefix));
            }
            if fallback.is_none() && major == 3 && minor >= 10 {
                fallback = Some((prog.to_string(), prefix));
            }
        }
    }
    fallback
}

fn create_python_venv(app: &AppHandle, venv_dir: &Path, cwd: &Path) -> Result<(), String> {
    let venv_str = venv_dir.to_string_lossy().into_owned();
    // 1. Prefer an installed Python 3.11-3.13.
    if let Some((sys_py, prefix)) = find_system_python_cmd() {
        let is_compatible = probe_python_minor(&sys_py, &prefix)
            .map(|(maj, min)| maj == 3 && (11..=13).contains(&min))
            .unwrap_or(false);
        if is_compatible {
            emit_setup_progress(
                app,
                "venv",
                format!("Creating Python virtual environment at {}...", venv_dir.display()),
                false,
                true,
            );
            let mut args: Vec<&str> = prefix;
            args.push("-m");
            args.push("venv");
            args.push(&venv_str);
            return run_logged_command(app, "venv", &sys_py, &args, Some(cwd), None);
        }
    }

    // 2. If only Python 3.14+/3.15+ is on PATH (e.g. Arch/mise latest), use uv to provision Python 3.12.
    let mut uv_check = Command::new("uv");
    uv_check.arg("--version");
    #[cfg(target_os = "windows")]
    uv_check.creation_flags(CREATE_NO_WINDOW);
    if uv_check.output().map(|o| o.status.success()).unwrap_or(false) {
        emit_setup_progress(
            app,
            "venv",
            format!(
                "Creating Python 3.12 virtual environment via uv at {}...",
                venv_dir.display()
            ),
            false,
            true,
        );
        return run_logged_command(
            app,
            "venv",
            "uv",
            &["venv", "--python", "3.12", "--seed", &venv_str],
            Some(cwd),
            None,
        );
    }

    // 3. Final fallback to whatever Python 3.10+ is available on PATH.
    let (sys_py, prefix) = find_system_python_cmd().ok_or_else(|| {
        "Python 3.11-3.13 was not found on PATH. Install Python 3.12 or uv first.".to_string()
    })?;
    emit_setup_progress(
        app,
        "venv",
        format!("Creating Python virtual environment at {}...", venv_dir.display()),
        false,
        true,
    );
    let mut args: Vec<&str> = prefix;
    args.push("-m");
    args.push("venv");
    args.push(&venv_str);
    run_logged_command(app, "venv", &sys_py, &args, Some(cwd), None)
}

fn python_command(python: &str) -> Command {
    let mut cmd = Command::new(python);
    // Linux AppImage's AppRun exports PYTHONHOME/PYTHONPATH pointing inside
    // its temporary mount/extract directory, which breaks host & venv Python
    // with "ModuleNotFoundError: No module named 'encodings'".
    cmd.env_remove("PYTHONHOME").env_remove("PYTHONPATH");
    cmd
}

fn is_ephemeral_appimage_dir(dir: &Path) -> bool {
    let s = dir.to_string_lossy();
    if s.contains("appimage_extracted_") || s.contains("/.mount_") {
        return true;
    }
    if let Ok(appdir) = std::env::var("APPDIR") {
        if !appdir.is_empty() && dir.starts_with(Path::new(&appdir)) {
            return true;
        }
    }
    false
}

fn dir_is_writable(dir: &Path) -> bool {
    let probe = dir.join(".khmer_dub_write_probe");
    if std::fs::write(&probe, b"ok").is_ok() {
        let _ = std::fs::remove_file(&probe);
        return true;
    }
    false
}

#[tauri::command]
async fn check_environment(app: AppHandle) -> EnvStatus {
    tauri::async_runtime::spawn_blocking(move || inspect_environment(Some(&app)))
        .await
        .unwrap_or_else(|_| EnvStatus {
            python_ok: false,
            python_found: false,
            python_path: "python".to_string(),
            runtime_mode: "system".to_string(),
            ffmpeg_ok: false,
            ffprobe_ok: false,
            pipeline_ok: false,
            project_root: String::new(),
            missing_packages: vec![],
            setup_hint: "Environment probe panicked.".to_string(),
            gpu_name: String::new(),
            cuda_ok: false,
        })
}

#[tauri::command]
async fn install_cuda_runtime(app: AppHandle) -> Result<EnvStatus, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let project_root = find_project_root(Some(&app))?;
        let current_env = inspect_environment(Some(&app));
        if !current_env.python_found {
            return Err(
                "Python runtime not found yet. Run 'Install / Repair Python Packages' first."
                    .to_string(),
            );
        }
        emit_setup_progress(
            &app,
            "cuda",
            "Installing PyTorch CUDA 12.4 wheel and onnxruntime-gpu...",
            false,
            true,
        );
        run_logged_command(
            &app,
            "cuda",
            &current_env.python_path,
            &[
                "-m",
                "pip",
                "install",
                "--upgrade",
                "--index-url",
                "https://download.pytorch.org/whl/cu124",
                "torch",
            ],
            Some(&project_root),
            None,
        )?;
        let _ = run_logged_command(
            &app,
            "cuda",
            &current_env.python_path,
            &["-m", "pip", "install", "--upgrade", "onnxruntime-gpu"],
            Some(&project_root),
            None,
        );
        let updated = inspect_environment(Some(&app));
        emit_setup_progress(
            &app,
            "complete",
            if updated.cuda_ok {
                "CUDA acceleration is active."
            } else {
                "CUDA packages installed; verify NVIDIA drivers are up to date."
            },
            true,
            updated.cuda_ok,
        );
        Ok(updated)
    })
    .await
    .map_err(|e| format!("CUDA installer panicked: {e}"))?
}

#[tauri::command]
async fn install_python_dependencies(app: AppHandle) -> Result<EnvStatus, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let project_root = find_project_root(Some(&app))?;
        let req_file = [
            project_root.join("requirements.txt"),
            app.path()
                .resource_dir()
                .map(|d| d.join("requirements.txt"))
                .unwrap_or_default(),
        ]
        .into_iter()
        .find(|p| p.is_file())
        .ok_or_else(|| "Could not locate requirements.txt to install packages.".to_string())?;

        let current_env = inspect_environment(Some(&app));
        let target_venv_py = if current_env.runtime_mode == "bundled"
            && Path::new(&current_env.python_path).is_file()
        {
            PathBuf::from(&current_env.python_path)
        } else if !is_ephemeral_appimage_dir(&project_root)
            && (project_root.join(".venv").is_dir() || dir_is_writable(&project_root))
        {
            let venv_dir = project_root.join(".venv");
            let py = venv_python_path(&venv_dir);
            let bad_version = py.is_file()
                && probe_python_minor(&py.to_string_lossy(), &[])
                    .map(|(maj, min)| maj == 3 && min >= 14)
                    .unwrap_or(false);
            if bad_version {
                let _ = std::fs::remove_dir_all(&venv_dir);
            }
            if !py.is_file() {
                create_python_venv(&app, &venv_dir, &project_root)?;
            }
            py
        } else {
            let rt_dir = user_runtime_dir(Some(&app))
                .ok_or_else(|| "Unable to resolve local AppData directory.".to_string())?;
            let _ = std::fs::create_dir_all(&rt_dir);
            let venv_dir = rt_dir.join(".venv");
            let py = venv_python_path(&venv_dir);
            let bad_version = py.is_file()
                && probe_python_minor(&py.to_string_lossy(), &[])
                    .map(|(maj, min)| maj == 3 && min >= 14)
                    .unwrap_or(false);
            if bad_version {
                let _ = std::fs::remove_dir_all(&venv_dir);
            }
            if !py.is_file() {
                create_python_venv(&app, &venv_dir, &rt_dir)?;
            }
            py
        };

        let py_str = target_venv_py.to_string_lossy().into_owned();
        emit_setup_progress(&app, "pip", "Upgrading pip...", false, true);
        run_logged_command(
            &app,
            "pip",
            &py_str,
            &["-m", "pip", "install", "--upgrade", "pip"],
            Some(&project_root),
            None,
        )?;

        if current_env
            .missing_packages
            .iter()
            .any(|p| p == "torch")
        {
            emit_setup_progress(
                &app,
                "torch",
                "Installing PyTorch CPU wheel (this may take a few minutes)...",
                false,
                true,
            );
            let _ = run_logged_command(
                &app,
                "torch",
                &py_str,
                &[
                    "-m",
                    "pip",
                    "install",
                    "--index-url",
                    "https://download.pytorch.org/whl/cpu",
                    "torch",
                ],
                Some(&project_root),
                None,
            );
        }

        let req_str = req_file.to_string_lossy().into_owned();
        emit_setup_progress(
            &app,
            "requirements",
            format!("Installing packages from {}...", req_file.display()),
            false,
            true,
        );
        run_logged_command(
            &app,
            "requirements",
            &py_str,
            &["-m", "pip", "install", "-r", &req_str],
            Some(&project_root),
            None,
        )?;

        let updated = inspect_environment(Some(&app));
        emit_setup_progress(
            &app,
            "complete",
            "Python dependency check finished.",
            true,
            updated.python_ok,
        );
        Ok(updated)
    })
    .await
    .map_err(|e| format!("Dependency installer panicked: {e}"))?
}

#[tauri::command]
async fn install_ffmpeg_winget(app: AppHandle) -> Result<EnvStatus, String> {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
        Err("Automatic FFmpeg install via winget is only supported on Windows.".to_string())
    }
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            emit_setup_progress(
                &app,
                "ffmpeg",
                "Installing FFmpeg via winget (Gyan.FFmpeg)...",
                false,
                true,
            );
            run_logged_command(
                &app,
                "ffmpeg",
                "winget",
                &[
                    "install",
                    "--id",
                    "Gyan.FFmpeg",
                    "-e",
                    "--accept-source-agreements",
                    "--accept-package-agreements",
                ],
                None,
                None,
            )?;
            let updated = inspect_environment(Some(&app));
            emit_setup_progress(
                &app,
                "complete",
                if updated.ffmpeg_ok {
                    "FFmpeg installed and ready."
                } else {
                    "FFmpeg installed; click Re-check or restart app if PATH hasn't refreshed."
                },
                true,
                updated.ffmpeg_ok,
            );
            Ok(updated)
        })
        .await
        .map_err(|e| format!("FFmpeg installer panicked: {e}"))?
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
fn save_project_json(path: String, payload: serde_json::Value) -> Result<(), String> {
    let serialized = serde_json::to_string_pretty(&payload)
        .map_err(|e| format!("Failed to serialize project JSON: {e}"))?;
    std::fs::write(&path, format!("{serialized}\n"))
        .map_err(|e| format!("Failed to write '{path}': {e}"))
}

#[tauri::command]
async fn export_audio_track(
    app: AppHandle,
    source_media_path: String,
    output_path: String,
    format: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = find_project_root(Some(&app))?;
        let ffmpeg_dir = find_ffmpeg_dir(&root, Some(&app));
        let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());
        let fmt = format.trim().to_lowercase();

        let mut cmd = Command::new("ffmpeg");
        cmd.env("PATH", &augmented_path)
            .arg("-y")
            .arg("-i")
            .arg(&source_media_path)
            .arg("-vn");
        if fmt == "wav" {
            cmd.args(["-acodec", "pcm_s16le", "-ar", "48000", "-ac", "2"]);
        } else {
            cmd.args(["-acodec", "libmp3lame", "-q:a", "2"]);
        }
        cmd.arg(&output_path);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let output = cmd
            .output()
            .map_err(|e| format!("Failed to run FFmpeg for audio export: {e}"))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let tail = stderr.lines().rev().take(6).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n");
            return Err(format!("FFmpeg audio export failed:\n{tail}"));
        }
        Ok(output_path)
    })
    .await
    .map_err(|e| format!("Audio export task panicked: {e}"))?
}

#[tauri::command]
async fn export_vertical_short(
    app: AppHandle,
    video_path: String,
    output_path: String,
    translated_json: Option<String>,
    dual_subtitles: bool,
    subtitle_font_size: u32,
    subtitle_box: bool,
    subtitle_style: Option<String>,
    blur_region: Option<serde_json::Value>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = find_project_root(Some(&app))?;
        let python = find_python_executable(&root, Some(&app));
        let ffmpeg_dir = find_ffmpeg_dir(&root, Some(&app));
        let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());

        let mut args = vec![
            "-u".to_string(),
            "-m".to_string(),
            "pipeline.shorts".to_string(),
            video_path,
            "-o".to_string(),
            output_path.clone(),
            "--subtitle-font-size".to_string(),
            subtitle_font_size.to_string(),
        ];
        if let Some(ref tr) = translated_json {
            if !tr.trim().is_empty() {
                args.push("--translated-json".to_string());
                args.push(tr.clone());
            }
        }
        if dual_subtitles {
            args.push("--dual-subtitles".to_string());
        }
        if !subtitle_box {
            args.push("--no-subtitle-box".to_string());
        }
        if let Some(ref style) = subtitle_style {
            let trimmed = style.trim();
            if trimmed == "capcut" || trimmed == "karaoke" || trimmed == "classic" {
                args.push("--subtitle-style".to_string());
                args.push(trimmed.to_string());
            }
        }
        if let Some(ref region) = blur_region {
            let enabled = region
                .get("enabled")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            if enabled {
                if let Ok(serialized) = serde_json::to_string(region) {
                    args.push("--blur-region".to_string());
                    args.push(serialized);
                }
            }
        }

        let mut cmd = python_command(&python);
        cmd.args(&args)
            .current_dir(&root)
            .env("PATH", &augmented_path)
            .env("PYTHONUTF8", "1");
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let output = cmd
            .output()
            .map_err(|e| format!("Failed to run 9:16 vertical short export: {e}"))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let tail = stderr
                .lines()
                .rev()
                .take(8)
                .collect::<Vec<_>>()
                .into_iter()
                .rev()
                .collect::<Vec<_>>()
                .join("\n");
            return Err(format!("9:16 vertical short export failed:\n{tail}"));
        }
        Ok(output_path)
    })
    .await
    .map_err(|e| format!("Vertical short export task panicked: {e}"))?
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CutVideoResult {
    pub output_video: String,
    pub output_json: Option<String>,
    pub segments: Option<Vec<serde_json::Value>>,
    pub kept_duration: f64,
    pub removed_duration: f64,
}

#[tauri::command]
async fn cut_video_parts(
    app: AppHandle,
    video_path: String,
    output_path: String,
    cut_ranges: Vec<(f64, f64)>,
    translated_json: Option<String>,
) -> Result<CutVideoResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = find_project_root(Some(&app))?;
        let python = find_python_executable(&root, Some(&app));
        let ffmpeg_dir = find_ffmpeg_dir(&root, Some(&app));
        let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());

        let cuts_json = serde_json::to_string(&cut_ranges)
            .map_err(|e| format!("Failed to serialize cut ranges: {e}"))?;

        let mut args = vec![
            "-u".to_string(),
            "-m".to_string(),
            "pipeline.trim".to_string(),
            video_path,
            "-o".to_string(),
            output_path,
            "--cuts".to_string(),
            cuts_json,
            "--json-output".to_string(),
        ];
        if let Some(ref tr) = translated_json {
            if !tr.trim().is_empty() {
                args.push("--translated-json".to_string());
                args.push(tr.clone());
            }
        }

        let mut cmd = python_command(&python);
        cmd.args(&args)
            .current_dir(&root)
            .env("PATH", &augmented_path)
            .env("PYTHONUTF8", "1");
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let output = cmd
            .output()
            .map_err(|e| format!("Failed to run video cut/trim command: {e}"))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let tail = stderr
                .lines()
                .rev()
                .take(8)
                .collect::<Vec<_>>()
                .into_iter()
                .rev()
                .collect::<Vec<_>>()
                .join("\n");
            return Err(format!("Video cut/trim failed:\n{tail}"));
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        let parsed: serde_json::Value = serde_json::from_str(stdout.trim())
            .map_err(|e| format!("Failed to parse trim result JSON: {e}"))?;

        let output_video = parsed
            .get("output_video")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();
        let output_json = parsed
            .get("output_json")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        let segments = parsed
            .get("segments")
            .and_then(|v| v.as_array().cloned());
        let kept_duration = parsed
            .get("kept_duration")
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0);
        let removed_duration = parsed
            .get("removed_duration")
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0);

        Ok(CutVideoResult {
            output_video,
            output_json,
            segments,
            kept_duration,
            removed_duration,
        })
    })
    .await
    .map_err(|e| format!("Video cut task panicked: {e}"))?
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

    let mut cmd = python_command(&python);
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

        let mut cmd = python_command(&python);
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

        let mut cmd = python_command(&python);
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

        let mut cmd = python_command(&python);
        cmd.args(&args)
            .current_dir(&root)
            .env("PYTHONIOENCODING", "utf-8")
            .env("PYTHONUTF8", "1")
            .env("PYTHONPATH", &root)
            .env("PATH", &augmented_path)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        if let Some(llm_cfg) = llm_config {
            let serialized = serde_json::to_string(&llm_cfg)
                .map_err(|e| format!("Failed to serialize LLM config: {e}"))?;
            cmd.env("KHMER_DUB_LLM_CONFIG", serialized);
        }
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to run re-translate ({python}): {e}"))?;
        let stdout = child.stdout.take().ok_or("Failed to capture stdout")?;
        let stderr = child.stderr.take().ok_or("Failed to capture stderr")?;

        let app_log = app.clone();
        let stderr_handle = std::thread::spawn(move || -> Vec<String> {
            let mut lines = Vec::new();
            for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                let _ = app_log.emit("pipeline-log", &line);
                lines.push(line);
            }
            lines
        });

        let mut parsed: Option<serde_json::Value> = None;
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&line) {
                parsed = Some(val);
            } else {
                let _ = app.emit("pipeline-log", &line);
            }
        }

        let stderr_lines = stderr_handle.join().unwrap_or_default();
        let status = child
            .wait()
            .map_err(|e| format!("Failed waiting for re-translate process: {e}"))?;
        if !status.success() {
            let tail = if let Some(err_idx) = stderr_lines
                .iter()
                .rposition(|line| line.trim_start().starts_with("Error:"))
            {
                stderr_lines[err_idx..].join("\n")
            } else {
                stderr_lines
                    .into_iter()
                    .rev()
                    .take(8)
                    .collect::<Vec<_>>()
                    .into_iter()
                    .rev()
                    .collect::<Vec<_>>()
                    .join("\n")
            };
            return Err(if tail.is_empty() {
                format!("Re-translate exited with status {status}")
            } else {
                tail
            });
        }

        let parsed = parsed
            .ok_or_else(|| "Re-translate produced no JSON output".to_string())?;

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

fn run_import_sub_command(
    app: &AppHandle,
    extra_args: Vec<String>,
    sub_mode: String,
    translate_backend: String,
    source_lang: Option<String>,
    glossary: Option<serde_json::Value>,
    llm_config: Option<serde_json::Value>,
) -> Result<SubtitleImportResult, String> {
    let root = find_project_root(Some(app))?;
    let python = find_python_executable(&root, Some(app));
    let ffmpeg_dir = find_ffmpeg_dir(&root, Some(app));
    let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());

    let mut args = vec![
        "-u".to_string(),
        "-m".to_string(),
        "pipeline.import_sub".to_string(),
        "--sub-mode".to_string(),
        sub_mode.clone(),
        "--translate-backend".to_string(),
        translate_backend.clone(),
        "--json".to_string(),
    ];
    args.extend(extra_args);

    if let Some(lang) = source_lang.filter(|s| !s.trim().is_empty() && s != "auto") {
        args.push("--source-lang".to_string());
        args.push(lang);
    }
    if let Some(gloss) = glossary {
        let serialized = serde_json::to_string(&gloss)
            .map_err(|e| format!("Failed to serialize glossary: {e}"))?;
        args.push("--glossary-json".to_string());
        args.push(serialized);
    }

    let mut cmd = python_command(&python);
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
        .map_err(|e| format!("Failed to import subtitles ({python}): {e}"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() {
            format!("Subtitle import exited with status {}", out.status)
        } else {
            err
        });
    }

    let stdout = String::from_utf8_lossy(&out.stdout);
    let parsed: serde_json::Value = serde_json::from_str(stdout.trim())
        .map_err(|e| format!("Invalid subtitle import JSON: {e}"))?;

    Ok(SubtitleImportResult {
        translated_json: parsed
            .get("translated_json")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .unwrap_or_default(),
        mode: parsed
            .get("mode")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .unwrap_or(sub_mode),
        backend: parsed
            .get("backend")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .unwrap_or(translate_backend),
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
}

#[tauri::command]
async fn probe_video_subtitles(
    app: AppHandle,
    video_path: String,
) -> Result<Vec<EmbeddedSubtitleStream>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = find_project_root(Some(&app))?;
        let python = find_python_executable(&root, Some(&app));
        let ffmpeg_dir = find_ffmpeg_dir(&root, Some(&app));
        let augmented_path = build_augmented_path(ffmpeg_dir.as_deref());

        let mut cmd = python_command(&python);
        cmd.args([
            "-u",
            "-m",
            "pipeline.import_sub",
            "--probe-video",
            &video_path,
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
            .map_err(|e| format!("Failed to probe subtitle tracks ({python}): {e}"))?;
        if !out.status.success() {
            return Ok(Vec::new());
        }

        let stdout = String::from_utf8_lossy(&out.stdout);
        let parsed: serde_json::Value = serde_json::from_str(stdout.trim()).unwrap_or_default();
        let streams = parsed
            .get("streams")
            .and_then(|v| v.as_array())
            .map(|items| {
                items
                    .iter()
                    .map(|item| EmbeddedSubtitleStream {
                        stream_index: item.get("stream_index").and_then(|v| v.as_u64()).unwrap_or(0)
                            as usize,
                        codec_name: item
                            .get("codec_name")
                            .and_then(|v| v.as_str())
                            .unwrap_or("unknown")
                            .to_string(),
                        language: item
                            .get("language")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string(),
                        title: item
                            .get("title")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string(),
                        is_text: item.get("is_text").and_then(|v| v.as_bool()).unwrap_or(false),
                    })
                    .collect()
            })
            .unwrap_or_default();
        Ok(streams)
    })
    .await
    .map_err(|e| format!("Subtitle probe panicked: {e}"))?
}

#[tauri::command]
async fn import_subtitle_file(
    app: AppHandle,
    subtitle_path: String,
    video_path: Option<String>,
    sub_mode: String,
    translate_backend: String,
    source_lang: Option<String>,
    glossary: Option<serde_json::Value>,
    llm_config: Option<serde_json::Value>,
) -> Result<SubtitleImportResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut extra = vec!["--subtitle".to_string(), subtitle_path];
        if let Some(vp) = video_path.filter(|s| !s.trim().is_empty()) {
            extra.push("--video".to_string());
            extra.push(vp);
        }
        run_import_sub_command(
            &app,
            extra,
            sub_mode,
            translate_backend,
            source_lang,
            glossary,
            llm_config,
        )
    })
    .await
    .map_err(|e| format!("Subtitle import panicked: {e}"))?
}

#[tauri::command]
async fn extract_embedded_subtitle(
    app: AppHandle,
    video_path: String,
    stream_index: usize,
    sub_mode: String,
    translate_backend: String,
    source_lang: Option<String>,
    glossary: Option<serde_json::Value>,
    llm_config: Option<serde_json::Value>,
) -> Result<SubtitleImportResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let extra = vec![
            "--video".to_string(),
            video_path,
            "--stream-index".to_string(),
            stream_index.to_string(),
        ];
        run_import_sub_command(
            &app,
            extra,
            sub_mode,
            translate_backend,
            source_lang,
            glossary,
            llm_config,
        )
    })
    .await
    .map_err(|e| format!("Embedded subtitle extract panicked: {e}"))?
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

        let mut cmd = python_command(&python);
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

        let mut cmd = python_command(&python);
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

        let mut cmd = python_command(&python);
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

        let mut cmd = python_command(&python);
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

        // Exit cleanly after returning the path so Windows NSIS can overwrite
        // the running binary without file-lock prompts.
        let exit_handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(400));
            exit_handle.exit(0);
        });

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

#[tauri::command]
fn show_main_window(window: tauri::WebviewWindow) {
    let _ = window.show();
    let _ = window.set_focus();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    {
        // Avoid WebKitGTK DMABUF/compositing SIGABRT and half-black tiled windows on
        // Linux Wayland/Hyprland (especially with NVIDIA GPUs and AppImages).
        let is_wayland = std::env::var_os("WAYLAND_DISPLAY").is_some()
            || std::env::var("XDG_SESSION_TYPE")
                .map(|v| v.eq_ignore_ascii_case("wayland"))
                .unwrap_or(false);
        if is_wayland {
            if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
                std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
            }
            if std::env::var_os("WEBKIT_DISABLE_COMPOSITING_MODE").is_none() {
                std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "1");
            }
        }
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            // Safety fallback: ensure the window always appears even if the
            // frontend takes unusually long or encounters an early error.
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(4));
                if let Some(win) = handle.get_webview_window("main") {
                    if !win.is_visible().unwrap_or(true) {
                        let _ = win.show();
                        let _ = win.set_focus();
                    }
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            check_environment,
            install_python_dependencies,
            install_ffmpeg_winget,
            install_cuda_runtime,
            run_dubbing_pipeline,
            save_translated_segments,
            load_translated_json,
            save_project_json,
            export_audio_track,
            export_vertical_short,
            cut_video_parts,
            export_subtitles_file,
            preview_segment_tts,
            preview_segments_batch,
            preview_dub_mix,
            retranslate_segments,
            probe_video_subtitles,
            import_subtitle_file,
            extract_embedded_subtitle,
            extract_waveform,
            list_folder_videos,
            check_for_updates,
            download_and_launch_update,
            reveal_in_explorer,
            show_main_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
