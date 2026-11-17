//! M32: every regular expression in the engine is built by `input_limits::SafeRegex`, which caps
//! the pattern's size and nesting, the input's size and the time a match may take. No endpoint
//! takes a user pattern today; this keeps the next one from building a `Regex` directly.

use std::path::{Path, PathBuf};

const ALLOWED: &str = "crates/spectra-api/src/input_limits.rs";

fn rust_files(dir: &Path, out: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            rust_files(&path, out);
        } else if path.extension().is_some_and(|e| e == "rs") {
            out.push(path);
        }
    }
}

#[test]
fn regexes_are_only_built_by_safe_regex() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..").canonicalize().unwrap();
    let mut files = Vec::new();
    for krate in std::fs::read_dir(root.join("crates")).unwrap() {
        let src = krate.unwrap().path().join("src");
        if src.is_dir() {
            rust_files(&src, &mut files);
        }
    }
    assert!(files.len() > 50, "found only {} source files under {}", files.len(), root.display());

    let mut offenders = Vec::new();
    for file in files {
        let rel = file.strip_prefix(&root).unwrap().to_string_lossy().replace('\\', "/");
        if rel == ALLOWED {
            continue;
        }
        let text = std::fs::read_to_string(&file).unwrap();
        for (i, line) in text.lines().enumerate() {
            let sanitized = line.replace("SafeRegex::new(", "");
            if ["Regex::new(", "RegexBuilder::new(", "RegexSet::new(", "Regex::from_str("]
                .iter()
                .any(|p| sanitized.contains(p))
            {
                offenders.push(format!("{rel}:{}: {}", i + 1, line.trim()));
            }
        }
    }
    assert!(
        offenders.is_empty(),
        "build regexes with spectra_api::input_limits::SafeRegex (size, nesting, input and time limits):\n{}",
        offenders.join("\n")
    );
}
