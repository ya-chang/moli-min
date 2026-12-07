// 情感系统移植验收测试：内容 A（上游 11 维状态机）+ 内容 B（豆包识别层）
// + 接线验证（per-character 隔离 / JSON 兼容 / 生成层暴露）。

use super::*;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};

use chrono::Duration;

static SEQ: AtomicU64 = AtomicU64::new(0);

fn temp_base(tag: &str) -> PathBuf {
    let n = SEQ.fetch_add(1, Ordering::Relaxed);
    let path = std::env::temp_dir().join(format!(
        "moli-emotion-test-{}-{}-{}",
        tag,
        std::process::id(),
        n
    ));
    let _ = fs::create_dir_all(&path);
    path
}

fn utc(value: &str) -> DateTime<Utc> {
    DateTime::parse_from_rfc3339(value)
        .unwrap()
        .with_timezone(&Utc)
}

fn emotion_at(base: &PathBuf, id: &str, last: DateTime<Utc>) -> Emotion {
    let engine = Emotion::with_base(base.clone());
    engine.set_character(id);
    {
        let mut guard = engine.inner.lock().unwrap();
        guard.characters.get_mut(id).unwrap().last_interaction = last;
    }
    engine
}

// ---------------------------------------------------------------------------
// A1. 默认状态与上游 EmotionFSM.ts DEFAULT_STATE 逐项一致
// ---------------------------------------------------------------------------
#[test]
fn default_state_matches_upstream_initial_values() {
    let s = EmotionalState::default();
    assert_eq!(s.happiness, 70.0, "happiness");
    assert_eq!(s.sadness, 10.0, "sadness");
    assert_eq!(s.anger, 0.0, "anger");
    assert_eq!(s.anxiety, 5.0, "anxiety");
    assert_eq!(s.affection, 50.0, "affection");
    assert_eq!(s.intimacy, 30.0, "intimacy");
    assert_eq!(s.trust, 40.0, "trust");
    assert_eq!(s.energy, 80.0, "energy");
    assert_eq!(s.miss_level, 20.0, "miss_level");
    assert_eq!(s.patience, 80.0, "patience");
    assert_eq!(s.current_mood, "happy", "current_mood");
}

// ---------------------------------------------------------------------------
// A2. 每小时衰减 1%
// ---------------------------------------------------------------------------
#[test]
fn one_hour_decay_is_one_percent() {
    let base = temp_base("decay1h");
    let now = utc("2026-12-07T12:00:00.000Z");
    let engine = emotion_at(&base, "decay", now - Duration::hours(1));
    {
        let mut guard = engine.inner.lock().unwrap();
        let ce = guard.characters.get_mut("decay").unwrap();
        ce.state.happiness = 90.0;
        ce.state.affection = 70.0;
        ce.state.intimacy = 50.0;
        ce.state.anger = 40.0;
        ce.state.sadness = 30.0;
    }
    let s = engine.process_message_at("你好", now);
    // factor = 1 - 1 * 0.01 = 0.99
    assert!((s.happiness - 89.8).abs() < 1e-9, "happiness={}", s.happiness);
    assert!((s.affection - 69.8).abs() < 1e-9, "affection={}", s.affection);
    assert!((s.intimacy - 49.8).abs() < 1e-9, "intimacy={}", s.intimacy);
    assert!((s.anger - 39.6).abs() < 1e-9, "anger={}", s.anger);
    assert!((s.sadness - 29.8).abs() < 1e-9, "sadness={}", s.sadness);
    assert_eq!(s.miss_level, 20.0, "1 小时不应触发思念增长");

    // 100 小时后 factor 归零：积极/消极都回到基线
    let base2 = temp_base("decay100h");
    let engine2 = emotion_at(&base2, "decay", now - Duration::hours(100));
    {
        let mut guard = engine2.inner.lock().unwrap();
        guard.characters.get_mut("decay").unwrap().state.happiness = 90.0;
    }
    let s2 = engine2.process_message_at("你好", now);
    assert_eq!(s2.happiness, 70.0, "factor 归零应回基线 70");
}

// ---------------------------------------------------------------------------
// A3. 沉默 2 小时 miss_level 上升
// ---------------------------------------------------------------------------
#[test]
fn silence_over_two_hours_raises_miss_level() {
    let base = temp_base("silence");
    let now = utc("2026-12-07T12:00:00.000Z");
    let engine = emotion_at(&base, "silence", now - Duration::hours(3));
    let s = engine.process_message_at("在吗", now);
    // hours=3 > 2 → miss += 3*2 = 6；minutes=180 > 120 → miss += 10，sadness += 2
    assert!((s.miss_level - 36.0).abs() < 1e-9, "miss_level={}", s.miss_level);
    assert!((s.sadness - 12.0).abs() < 1e-9, "sadness={}", s.sadness);
}

// ---------------------------------------------------------------------------
// A4. 关键词命中加值
// ---------------------------------------------------------------------------
#[test]
fn love_keywords_apply_upstream_deltas() {
    let base = temp_base("love");
    let now = utc("2026-12-07T12:00:00.000Z");
    let engine = emotion_at(&base, "love", now);
    let s = engine.process_message_at("爱你", now);
    assert_eq!(s.happiness, 90.0);
    assert_eq!(s.affection, 55.0);
    assert_eq!(s.intimacy, 33.0);
    let guard = engine.inner.lock().unwrap();
    let ce = guard.characters.get("love").unwrap();
    assert_eq!(ce.emotional_memory.len(), 1);
    assert_eq!(ce.emotional_memory[0].event, "收到爱意表达");
    assert_eq!(ce.emotional_memory[0].impact, 20.0);
}

// ---------------------------------------------------------------------------
// A5. mood 六分支边界
// ---------------------------------------------------------------------------
#[test]
fn mood_six_branch_boundaries() {
    let mut s = EmotionalState::default();
    s.anger = 0.0;
    s.sadness = 10.0;
    s.anxiety = 5.0;

    s.happiness = 70.0;
    assert_eq!(calculate_mood(&s), "neutral", "70 不 > 70");
    s.anger = 60.0;
    assert_eq!(calculate_mood(&s), "neutral", "60 不 > 60");
    s.anger = 61.0;
    assert_eq!(calculate_mood(&s), "angry");

    s.anger = 0.0;
    s.sadness = 60.0;
    assert_eq!(calculate_mood(&s), "neutral");
    s.sadness = 61.0;
    assert_eq!(calculate_mood(&s), "sad");

    s.sadness = 10.0;
    s.anxiety = 60.0;
    assert_eq!(calculate_mood(&s), "neutral");
    s.anxiety = 61.0;
    assert_eq!(calculate_mood(&s), "anxious");

    s.anxiety = 5.0;
    s.happiness = 40.0;
    assert_eq!(calculate_mood(&s), "low", "40 不 > 40");
    s.happiness = 41.0;
    assert_eq!(calculate_mood(&s), "neutral");
    s.happiness = 70.0;
    assert_eq!(calculate_mood(&s), "neutral");
    s.happiness = 71.0;
    assert_eq!(calculate_mood(&s), "happy");
}

// ---------------------------------------------------------------------------
// A6. 吵架 → 30 分钟 → 可和好 → anger 下降
// ---------------------------------------------------------------------------
#[test]
fn fight_to_reconcile_cycle() {
    let base = temp_base("fight");
    let now = utc("2026-12-07T12:00:00.000Z");
    let engine = emotion_at(&base, "fight", now);
    {
        let mut guard = engine.inner.lock().unwrap();
        guard.characters.get_mut("fight").unwrap().state.anger = 50.0;
    }
    engine.start_fighting_at(now);
    assert_eq!(engine.get_state().anger, 80.0, "start_fighting: anger +30");
    assert!(!engine.should_reconcile_at(now + Duration::minutes(30)), "30 分钟边界不可和好");
    assert!(engine.should_reconcile_at(now + Duration::minutes(31)), ">30 分钟可和好");

    engine.reconcile_at(now + Duration::minutes(31));
    let state = engine.get_state();
    assert_eq!(state.anger, 40.0, "reconcile: anger -40");
    assert_eq!(state.happiness, 80.0, "reconcile: happiness +10");
    assert!(!engine.should_reconcile_at(now + Duration::minutes(32)), "和好后不再可和好");

    let guard = engine.inner.lock().unwrap();
    let ce = guard.characters.get("fight").unwrap();
    assert!(!ce.reconciliation.is_fighting);
    assert!(ce.reconciliation.last_reconciliation_time.is_some());
}

// ---------------------------------------------------------------------------
// A7. 情绪事件 50 条环形淘汰
// ---------------------------------------------------------------------------
#[test]
fn emotional_memory_keeps_only_latest_50() {
    let base = temp_base("events");
    let now = utc("2026-12-07T12:00:00.000Z");
    let engine = emotion_at(&base, "events", now);
    for i in 0..60 {
        engine.process_message_at(&format!("爱你 {}", i), now);
    }
    let guard = engine.inner.lock().unwrap();
    let ce = guard.characters.get("events").unwrap();
    assert_eq!(ce.emotional_memory.len(), 50, "超过 50 条应 shift 淘汰");
    assert!(ce.emotional_memory.iter().all(|ev| ev.event == "收到爱意表达"));
    assert_eq!(ce.conversation_streak, 60, "每条消息 streak +1");
}

// ---------------------------------------------------------------------------
// A8. 内容 A 与内容 B 叠加而非覆盖
// ---------------------------------------------------------------------------
#[test]
fn recognized_user_emotion_stacks_with_love_keywords() {
    let base = temp_base("stack");
    let now = utc("2026-12-07T12:00:00.000Z");
    let engine = emotion_at(&base, "stack", now);
    let signal = analyze_user_emotion("我好爱你，真的很生气");
    assert_eq!(signal.label, "愤怒", "识别层应判为愤怒");
    assert_eq!(signal.user_emotion(), Some("angry"));

    let s = engine.process_message_at("我好爱你，真的很生气", now);
    // 爱意 +20/+5/+3，愤怒 -15/+10(sad)/-5(energy)/+10(anger) 同时生效
    assert_eq!(s.happiness, 75.0);
    assert_eq!(s.affection, 55.0);
    assert_eq!(s.intimacy, 33.0);
    assert_eq!(s.sadness, 20.0);
    assert_eq!(s.energy, 75.0);
    assert_eq!(s.anger, 10.0);
}

// ---------------------------------------------------------------------------
// B1. 否定衰减 ×0.5、程度副词放大 ×1.5
// ---------------------------------------------------------------------------
#[test]
fn negation_halves_and_amplifier_multiplies() {
    let base = analyze_user_emotion("开心");
    let neg = analyze_user_emotion("不开心");
    let amp = analyze_user_emotion("非常开心");
    assert_eq!(base.label, "快乐");
    assert!((neg.intensity - base.intensity * 0.5).abs() < 1e-9,
        "否定: {} vs {}", neg.intensity, base.intensity * 0.5);
    assert!((amp.intensity - base.intensity * 1.5).abs() < 1e-9,
        "放大: {} vs {}", amp.intensity, base.intensity * 1.5);
}

#[test]
fn exclamation_marks_raise_arousal() {
    let plain = analyze_user_emotion("开心");
    let excited = analyze_user_emotion("开心！！");
    assert!(excited.arousal > plain.arousal);
}

// ---------------------------------------------------------------------------
// B2. LISTEN → LABEL → SUPPORT 三态推进 + 情绪切换重新 LABEL
// ---------------------------------------------------------------------------
#[test]
fn listen_label_support_transition() {
    let mut state = DoubaoState::default();
    let t1 = "最近总是睡不着，心里特别焦虑，不知道怎么办";
    let rec1 = analyze_user_emotion(t1);
    assert_eq!(rec1.label, "焦虑");
    let hint1 = state.step(t1, &rec1);
    assert_eq!(state.stage, "LABEL");
    assert!(hint1.contains("我理解得对吗"), "hint1={}", hint1);

    let t2 = "嗯，是的";
    let rec2 = analyze_user_emotion(t2);
    let hint2 = state.step(t2, &rec2);
    assert_eq!(state.stage, "SUPPORT");
    assert!(state.confirmed);
    assert!(hint2.contains("写下来"), "SUPPORT 应给单条建议, hint2={}", hint2);

    let t3 = "今天收到好消息，我特别开心！";
    let rec3 = analyze_user_emotion(t3);
    assert_eq!(rec3.label, "快乐");
    state.step(t3, &rec3);
    assert_eq!(state.stage, "LABEL", "新情绪出现应重新 LABEL");
    assert!(!state.confirmed);
}

// ---------------------------------------------------------------------------
// B3. 跨轮强度衰减 0.82
// ---------------------------------------------------------------------------
#[test]
fn cross_turn_decay_is_082() {
    let mut state = DoubaoState::default();
    let t1 = "非常焦虑";
    let rec1 = analyze_user_emotion(t1);
    state.step(t1, &rec1);
    let before = state.intensity;

    let t2 = "今天天气不错";
    let rec2 = analyze_user_emotion(t2);
    assert_eq!(rec2.label, "未知");
    state.step(t2, &rec2);
    assert!((state.intensity - before * 0.82).abs() < 1e-9,
        "{} vs {}", state.intensity, before * 0.82);
    assert_eq!(state.turns, 1);
}

// ---------------------------------------------------------------------------
// B4. NEUTRAL_BAN 说教句式过滤 + 生成层只给一条建议
// ---------------------------------------------------------------------------
#[test]
fn neutral_ban_filters_preachy_phrases() {
    assert_eq!(
        sanitize_reply("你不应该这样想，你要学会放下"),
        "这样想，放下"
    );
    let mut state = DoubaoState::default();
    state.stage = "SUPPORT".to_string();
    state.label = "悲伤".to_string();
    state.confirmed = true;
    let reply = state.generate("嗯", &analyze_user_emotion("嗯"));
    assert!(reply.contains("如果愿意"), "生成层应给一条建议: {}", reply);
    assert!(!reply.contains("你应该"));
}

// ---------------------------------------------------------------------------
// B5. 生成提示通过 get_response_hint 暴露
// ---------------------------------------------------------------------------
#[test]
fn response_hint_exposed_after_processing() {
    let base = temp_base("hint");
    let now = utc("2026-12-07T12:00:00.000Z");
    let engine = emotion_at(&base, "hint", now);
    engine.process_message_at("最近特别焦虑，不知道怎么办", now);
    let hint = engine.get_response_hint();
    assert!(hint.contains("我理解得对吗"), "hint={}", hint);
}

// ---------------------------------------------------------------------------
// 接线 1. 两个角色状态互不串
// ---------------------------------------------------------------------------
#[test]
fn two_characters_do_not_share_state() {
    let base = temp_base("isolation");
    let now = utc("2026-12-07T12:00:00.000Z");
    let engine = Emotion::with_base(base.clone());
    engine.set_character("charA");
    let a = engine.process_message_at("爱你", now);
    assert_eq!(a.happiness, 90.0);

    engine.set_character("charB");
    let b = engine.process_message_at("你好", now);
    assert_eq!(b.happiness, 70.0, "charB 必须拿到自己的初始状态");

    engine.set_character("charA");
    assert_eq!(engine.get_state().happiness, 90.0, "切回 charA 不应串到 charB");
    assert!(base.join("charA.json").is_file());
    assert!(base.join("charB.json").is_file());
}

// ---------------------------------------------------------------------------
// 接线 2. JSON 落盘后重载状态一致
// ---------------------------------------------------------------------------
#[test]
fn json_roundtrip_preserves_state_and_events() {
    let base = temp_base("roundtrip");
    let now = utc("2026-12-07T12:00:00.000Z");
    let engine = Emotion::with_base(base.clone());
    engine.set_character("rt");
    let saved = engine.process_message_at("爱你", now);
    assert_eq!(saved.happiness, 90.0);

    let raw = fs::read_to_string(base.join("rt.json")).unwrap();
    let file: EmotionFile = serde_json::from_str(&raw).unwrap();
    assert_eq!(file.state.happiness, 90.0);
    assert_eq!(file.state.miss_level, 20.0);
    assert_eq!(file.state.last_interaction, iso(now));
    assert_eq!(file.conversation_streak, 1);
    assert_eq!(file.emotional_memory.len(), 1);
    let value: serde_json::Value = serde_json::from_str(&raw).unwrap();
    assert!(value.get("emotionalMemory").is_some());
    assert!(value.get("conversationStreak").is_some());
    assert!(value.get("state").unwrap().get("missLevel").is_some());

    let reloaded = Emotion::with_base(base);
    reloaded.set_character("rt");
    let state = reloaded.get_state();
    assert_eq!(state.happiness, saved.happiness);
    assert_eq!(state.sadness, saved.sadness);
    assert_eq!(state.current_mood, saved.current_mood);
    let guard = reloaded.inner.lock().unwrap();
    let ce = guard.characters.get("rt").unwrap();
    assert_eq!(ce.conversation_streak, 1);
    assert_eq!(ce.emotional_memory.len(), 1);
}

// ---------------------------------------------------------------------------
// 接线 3. 旧 21 个角色 JSON 格式（无顶层 conversationStreak）兼容读取
// ---------------------------------------------------------------------------
#[test]
fn legacy_twenty_one_json_files_load() {
    let base = temp_base("legacy21");
    for i in 0..21 {
        let id = format!("char_{}", i);
        let body = format!(
            r#"{{
  "state": {{
    "happiness": {happiness},
    "sadness": 10,
    "anger": 0,
    "anxiety": 5,
    "affection": 50,
    "intimacy": 30,
    "trust": 40,
    "energy": 80,
    "missLevel": 20,
    "patience": 80,
    "currentMood": "neutral",
    "lastInteraction": "2026-07-15T04:18:34.059Z",
    "conversationStreak": {streak}
  }},
  "emotionalMemory": [],
  "reconciliation": {{
    "isFighting": false,
    "lastFightTime": null,
    "lastReconciliationTime": null
  }}
}}"#,
            happiness = 60.0 + i as f64,
            streak = i + 1
        );
        fs::write(base.join(format!("{}.json", id)), body).unwrap();
    }

    let engine = Emotion::with_base(base);
    for i in 0..21 {
        let id = format!("char_{}", i);
        engine.set_character(&id);
        let guard = engine.inner.lock().unwrap();
        let ce = guard.characters.get(&id).unwrap();
        assert!((ce.state.happiness - (60.0 + i as f64)).abs() < 1e-9, "{}", id);
        assert_eq!(ce.conversation_streak, (i + 1) as i64, "{}", id);
        assert_eq!(ce.state.current_mood, "neutral", "{}", id);
        assert!(ce.last_interaction.timestamp() > 0, "{}", id);
    }
}

// ---------------------------------------------------------------------------
// 接线 4. trait 接线：learning 空桩返回值被忽略，真实 process_message 生效
// ---------------------------------------------------------------------------
#[test]
fn trait_entry_uses_local_recognition_not_learning_stub() {
    let base = temp_base("trait");
    // trait 入口 process_message() 内部走 process_message_local() → Utc::now()，
    // 无法注入固定时间。这里把 last_interaction 设为当前时刻，使沉默惩罚恒不触发，
    // 断言只验证「识别走本地 analyze_user_emotion 而非 learning 桩」这一件事。
    let engine = emotion_at(&base, "trait", Utc::now());
    let learning_stub_output = EmotionalState::default(); // learning 桩的全默认值
    let s = EmotionStub::process_message(&engine, "我好难过", &learning_stub_output);
    // "难过" → 悲伤 → userEmotion=sad → sadness +5, affection +2
    assert_eq!(s.sadness, 15.0);
    assert_eq!(s.affection, 52.0);
}

// ---------------------------------------------------------------------------
// 修复回归：豆包三态机 + 共情话术跨轮落盘（原先不持久化，每轮新建引擎即丢失）
// ---------------------------------------------------------------------------
#[test]
fn doubao_state_and_hint_survive_engine_restart() {
    let base = temp_base("doubao-persist");
    let t0 = utc("2026-12-07T12:00:00.000Z");
    let t1 = utc("2026-12-07T12:01:00.000Z");

    // 第一轮：倾诉情绪 → 进入 LABEL，生成共情话术
    let engine = Emotion::with_base(base.clone());
    engine.set_character("dp");
    let _ = engine.process_message_at("我今天真的好难过", t0);
    let before = engine.doubao_state();
    assert_eq!(before.stage, "LABEL", "倾诉后应进入 LABEL");
    let hint_before = engine.get_response_hint();
    assert!(!hint_before.is_empty(), "应生成共情话术");

    // 模拟下一轮对话：全新引擎实例（chat_send 每轮 ChatEngine::default()）
    let reloaded = Emotion::with_base(base);
    reloaded.set_character("dp");
    let after = reloaded.doubao_state();
    assert_eq!(after.stage, before.stage, "三态机阶段必须跨轮保留");
    assert_eq!(after.label, before.label, "情绪标签必须跨轮保留");
    assert!((after.intensity - before.intensity).abs() < 1e-9, "强度必须跨轮保留");
    assert_eq!(reloaded.get_response_hint(), hint_before, "共情话术必须跨轮保留");

    // 第二轮：确认语 → 从恢复的 LABEL 推进到 SUPPORT
    let s2 = reloaded.process_message_at("嗯，是的", t1);
    let _ = s2;
    assert_eq!(reloaded.doubao_state().stage, "SUPPORT", "确认后应推进到 SUPPORT");
    assert!(reloaded.doubao_state().confirmed, "确认标志应为 true");
}

#[test]
fn legacy_json_without_doubao_defaults_to_listen() {
    let base = temp_base("legacy-doubao");
    fs::create_dir_all(&base).unwrap();
    // 旧格式 JSON：无 doubao / responseHint 字段
    let legacy = r#"{
        "state": {
            "happiness": 70.0, "sadness": 10.0, "anger": 0.0, "anxiety": 0.0,
            "affection": 50.0, "intimacy": 30.0, "trust": 40.0, "energy": 80.0,
            "missLevel": 20.0, "patience": 80.0, "currentMood": "neutral",
            "lastInteraction": "2026-12-07T12:00:00.000Z"
        },
        "emotionalMemory": [],
        "reconciliation": {"isFighting": false},
        "conversationStreak": 3
    }"#;
    fs::write(base.join("old.json"), legacy).unwrap();
    let engine = Emotion::with_base(base);
    engine.set_character("old");
    let st = engine.doubao_state();
    assert_eq!(st.stage, "LISTEN", "旧文件缺失 doubao 应默认 LISTEN");
    assert_eq!(engine.get_response_hint(), "", "旧文件缺失 hint 应默认空串");
    assert_eq!(engine.get_state().happiness, 70.0, "旧状态仍须正确加载");
}
