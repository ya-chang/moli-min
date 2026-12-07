// 并发契约测试：RwLock 读写、原子写、双角色并发不串状态。
// 全部为新增文件，不修改产品代码。

use chrono::Utc;
use moli_min_tauri_lib::engine::emotion::Emotion;
use moli_min_tauri_lib::engine::memory::{Memory, RawMessage};
use moli_min_tauri_lib::engine::stubs::MemoryStub;
use moli_min_tauri_lib::store::paths;
use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::thread;

static SEQ: AtomicU64 = AtomicU64::new(0);

fn fresh_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "{}-{}-{}",
        tag,
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir_all(&dir).expect("创建临时目录");
    dir
}

fn raw(id: i64, role: &str, content: &str) -> RawMessage {
    RawMessage {
        id,
        r: role.to_string(),
        c: content.to_string(),
        ts: id,
        uses: 0,
        lr: id,
    }
}

#[test]
fn memory_rwlock_concurrent_writes_are_lossless_and_isolated() {
    let base = fresh_dir("moli-concurrent-memory");
    let memory = Arc::new(Memory::with_base(base));

    let mut handles = Vec::new();
    for role in ["alpha", "beta"] {
        let memory = memory.clone();
        handles.push(thread::spawn(move || {
            for index in 0..40 {
                memory.mutate_session(role, |session| {
                    session
                        .raw
                        .push(raw(index + 1, "user", &format!("{}-{}", role, index)));
                });
            }
        }));
    }
    for handle in handles {
        handle.join().expect("写线程不得 panic");
    }

    assert_eq!(memory.raw_len("alpha"), 40);
    assert_eq!(memory.raw_len("beta"), 40);
    memory.set_character("alpha");
    let alpha = memory.context("随便问一句吗？");
    memory.set_character("beta");
    let beta = memory.context("随便问一句吗？");
    assert!(alpha.recent_messages.iter().all(|line| line.starts_with("user: alpha-")));
    assert!(beta.recent_messages.iter().all(|line| line.starts_with("user: beta-")));
}

#[test]
fn memory_rwlock_supports_concurrent_readers() {
    let base = fresh_dir("moli-concurrent-read");
    let memory = Arc::new(Memory::with_base(base));
    memory.set_character("reader");
    for index in 0..20 {
        memory.record("user", &format!("消息-{}", index));
    }

    let mut handles = Vec::new();
    for _ in 0..8 {
        let memory = memory.clone();
        handles.push(thread::spawn(move || {
            for _ in 0..20 {
                let ctx = memory.context("消息-1 是什么？");
                assert!(!ctx.recent_messages.is_empty());
            }
        }));
    }
    for handle in handles {
        handle.join().expect("读线程不得 panic");
    }
    assert_eq!(memory.raw_len("reader"), 20);
}

#[test]
fn emotion_atomic_write_and_two_role_concurrency_do_not_bleed() {
    let base = fresh_dir("moli-concurrent-emotion");
    let mut handles = Vec::new();

    for (role, content) in [
        ("sad-role", "我真的很崩溃，好难过"),
        ("happy-role", "今天太开心了，简直完美"),
    ] {
        let base = base.clone();
        handles.push(thread::spawn(move || {
            let emotion = Emotion::with_base(base);
            emotion.set_character(role);
            for _ in 0..8 {
                emotion.process_message_at(content, Utc::now());
                assert!(!emotion.get_response_hint().is_empty(), "hint 必须可持续读取");
            }
        }));
    }
    for handle in handles {
        handle.join().expect("情感写线程不得 panic");
    }

    for role in ["sad-role", "happy-role"] {
        let path = base.join(format!("{}.json", role));
        let text = fs::read_to_string(&path).expect("情感文件必须存在");
        let parsed: Value = serde_json::from_str(&text).expect("不得留下半截 JSON");
        assert!(parsed.get("doubao").is_some());
        assert!(parsed.get("state").is_some());
    }

    let sad = Emotion::with_base(base.clone());
    sad.set_character("sad-role");
    let happy = Emotion::with_base(base);
    happy.set_character("happy-role");
    assert_ne!(sad.get_state().sadness, happy.get_state().sadness);
}

#[test]
fn paths_singleton_is_safe_under_concurrent_init() {
    let root = fresh_dir("moli-concurrent-paths");
    let mut handles = Vec::new();
    for index in 0..8 {
        let root = root.clone();
        handles.push(thread::spawn(move || {
            let _ = fs::create_dir_all(root.join("global"));
            paths::init(&root);
            let _ = index;
        }));
    }
    for handle in handles {
        handle.join().expect("paths::init 并发调用不得 panic");
    }
    assert_eq!(paths::base(), root);
}
