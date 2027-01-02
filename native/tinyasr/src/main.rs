//! `kuulas-tinyasr <model.tzf> <vad.onnx> <audio.f32> <out.json> <language> <threads>`
//!
//! `<audio.f32>` is mono 16 kHz float32, little-endian, without a header. Progress goes to
//! stdout as `{"progress": 0..1}` lines, at most one per percent. The words go to
//! `<out.json>` as `{"words": [{"word", "start", "end"}]}`, in seconds.

use std::fmt::Write as _;
use std::fs::File;
use std::io::{BufReader, Read, Write as _};
use std::process::ExitCode;

use tinyasr::{DEFAULT_BEAM, Models, Transcription, Word};

/// Ten seconds of audio at a time: the recogniser keeps only what it still needs.
const BLOCK: usize = 160_000 * 4;

fn quoted(text: &str) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '"' | '\\' => out.extend(['\\', c]),
            c if (c as u32) < 0x20 => write!(out, "\\u{:04x}", c as u32).unwrap(),
            c => out.push(c),
        }
    }
    out + "\""
}

/// Add `found` to `words`; a word marked `join` continues the one before.
fn add(words: &mut Vec<Word>, found: Vec<Word>) {
    for word in found {
        if word.text.trim().is_empty() {
            continue;
        }
        match words.last_mut() {
            Some(last) if word.join => {
                last.text.push_str(word.text.trim());
                last.end = last.end.max(word.end);
            }
            _ => words.push(word),
        }
    }
}

fn run(args: &[String]) -> Result<(), String> {
    let [model, vad, audio, out, language, threads] = args else {
        return Err("usage: kuulas-tinyasr <model> <vad> <audio.f32> <out.json> <language> <threads>".into());
    };
    let threads = threads.parse().map_err(|_| "threads: not a number")?;
    let mut models = Models::load_file(model, vad)?;
    models.set_threads(threads);
    let mut heard = Transcription::new(&models, language, DEFAULT_BEAM)?;

    let file = File::open(audio).map_err(|e| format!("{audio}: {e}"))?;
    let total = file.metadata().map_err(|e| e.to_string())?.len().max(1);
    let mut file = BufReader::new(file);
    let (mut words, mut read, mut told) = (Vec::new(), 0u64, 0);
    loop {
        let mut block = Vec::with_capacity(BLOCK);
        let n = file.by_ref().take(BLOCK as u64).read_to_end(&mut block).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        let samples: Vec<f32> = block.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect();
        heard.push(&samples);
        while let Some(found) = heard.next() {
            add(&mut words, found);
        }
        read += n as u64;
        let percent = (read * 100 / total).min(99);
        if percent > told {
            told = percent;
            println!("{{\"progress\": {}}}", percent as f64 / 100.0);
            std::io::stdout().flush().ok();
        }
    }
    heard.finish();
    while let Some(found) = heard.next() {
        add(&mut words, found);
    }
    let rows: Vec<String> = words
        .iter()
        .map(|w| format!("{{\"word\": {}, \"start\": {:.3}, \"end\": {:.3}}}", quoted(w.text.trim()), w.start, w.end))
        .collect();
    std::fs::write(out, format!("{{\"words\": [{}]}}", rows.join(", "))).map_err(|e| format!("{out}: {e}"))
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn word(text: &str, start: f32, end: f32, join: bool) -> Word {
        Word { text: text.into(), start, end, join }
    }

    #[test]
    fn text_is_valid_json() {
        assert_eq!(quoted("a\"b\\c\nä"), "\"a\\\"b\\\\c\\u000aä\"");
    }

    #[test]
    fn a_joined_part_continues_the_word_before() {
        let mut words = Vec::new();
        add(&mut words, vec![word("Hei", 0.0, 0.4, false), word(" ", 0.4, 0.4, false)]);
        add(&mut words, vec![word(",", 0.4, 0.5, true), word("taas", 0.6, 0.9, false)]);
        assert_eq!(words, vec![word("Hei,", 0.0, 0.5, false), word("taas", 0.6, 0.9, false)]);
    }
}
