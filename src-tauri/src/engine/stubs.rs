// src/main/engine/stubs.ts → stubs.rs
// 15 个不移植系统的统一桩层：trait + 默认空实现。
// 每个 impl 上方保留 "// 此处后续由重写版 X 系统替换"。
// 禁止在 ChatEngine 中删除任何桩调用行。

use std::collections::HashMap;
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmotionalState {
    pub happiness: f64,
    pub sadness: f64,
    pub anger: f64,
    pub anxiety: f64,
    pub affection: f64,
    pub intimacy: f64,
    pub trust: f64,
    pub energy: f64,
    pub miss_level: f64,
    pub patience: f64,
    pub current_mood: String,
}

impl Default for EmotionalState {
    fn default() -> Self {
        // 以上游 moli-upstream/src/main/emotion/EmotionFSM.ts DEFAULT_STATE 为准
        Self {
            happiness: 70.0,
            sadness: 10.0,
            anger: 0.0,
            anxiety: 5.0,
            affection: 50.0,
            intimacy: 30.0,
            trust: 40.0,
            energy: 80.0,
            miss_level: 20.0,
            patience: 80.0,
            current_mood: "happy".to_string(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct MemoryContext {
    pub relevant_memories: Vec<String>,
    pub summaries: Vec<String>,
    pub recent_messages: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct StructuredMemory {
    pub l1_core: Vec<String>,
    pub l2_important: Vec<String>,
}

#[derive(Debug, Clone, Default)]
pub struct SongInfo {
    pub name: String,
    pub artist: String,
    pub description: String,
}

#[derive(Debug, Clone, Default)]
pub struct EmojiConfig {
    pub frequency_mode: String,
}

// 1. memory
pub trait MemoryStub {
    /// 由 ChatEngine 在 send 流程开头绑定当前角色；其余 14 个实现走默认空实现。
    fn set_character(&self, _id: &str) {}
    fn add_message(&self, _role: &str, _content: &str) {}
    fn get_context(&self, _query: &str) -> MemoryContext {
        MemoryContext::default()
    }
    fn save(&self) {}
}

// 此处由重写版 memory 系统替换：NMAFC 三层衰减 + 两级存储，按角色隔离。
pub use crate::engine::memory::Memory;

// 2. learning
pub trait LearningStub {
    fn analyze_message(&self, _content: &str) -> EmotionalState {
        EmotionalState::default()
    }
}
pub struct Learning;

// 此处后续由重写版 learning 系统替换
impl LearningStub for Learning {}

// 3. emotion
pub trait EmotionStub {
    /// 由 ChatEngine 在 send 流程开头绑定当前角色；其余 14 个实现走默认空实现。
    fn set_character(&self, _id: &str) {}
    fn process_message(&self, _content: &str, _emotion: &EmotionalState) -> EmotionalState {
        EmotionalState::default()
    }
    fn should_reconcile(&self) -> bool {
        false
    }
    fn reconcile(&self) {}
    fn get_state(&self) -> EmotionalState {
        EmotionalState::default()
    }
    /// 豆包识别层生成的共情提示；未替换的空桩默认返回空串。
    fn get_response_hint(&self) -> String {
        String::new()
    }
}

// 此处由重写版 emotion 系统替换：EmotionFSM 11 维状态机 + 豆包识别三态机，
// 内部按角色分片（Mutex<HashMap<String, CharacterEmotion>>），真实 impl 在 emotion/mod.rs。
pub use crate::engine::emotion::Emotion;

// 4. knowledge
pub trait KnowledgeStub {
    fn read_structured_memory(&self) -> StructuredMemory {
        StructuredMemory::default()
    }
    fn touch_memory(&self, _topic: &str) {}
    fn read_persona(&self) -> String {
        String::new()
    }
    fn read_chat_summary(&self) -> String {
        String::new()
    }
    fn read_style_learning(&self) -> String {
        String::new()
    }
}
pub struct Knowledge;

// 此处后续由重写版 knowledge 系统替换
impl KnowledgeStub for Knowledge {}

// 5. filter
pub trait FilterStub {
    fn filter(&self, text: &str) -> String {
        text.to_string()
    }
    fn build_prompt_section(&self) -> String {
        String::new()
    }
}
pub struct Filter;

// 此处后续由重写版 filter 系统替换
impl FilterStub for Filter {}

// 6. music
pub trait MusicStub {
    fn build_context(&self, _song: &SongInfo) -> String {
        String::new()
    }
}
pub struct Music;

// 此处后续由重写版 music 系统替换
impl MusicStub for Music {}

// 7. awareness
pub trait AwarenessStub {
    fn build_prompt(&self) -> String {
        String::new()
    }
}
pub struct Awareness;

// 此处后续由重写版 awareness 系统替换
impl AwarenessStub for Awareness {}

// 8. tts
pub trait TtsStub {
    fn synthesize(&self, _text: &str) {}
    fn filter_for_tts(&self, text: &str) -> String {
        text.to_string()
    }
}
pub struct Tts;

// 此处后续由重写版 tts 系统替换
impl TtsStub for Tts {}

// 9. plugins
pub trait PluginsStub {
    fn global_prompts(&self) -> Vec<String> {
        Vec::new()
    }
    fn character_prompts(&self, _character_id: &str) -> Vec<String> {
        Vec::new()
    }
}
pub struct Plugins;

// 此处后续由重写版 plugins 系统替换
impl PluginsStub for Plugins {}

// 10. emojis
pub trait EmojisStub {
    fn get_config(&self, _character_id: &str) -> Option<EmojiConfig> {
        None
    }
    fn should_send(&self, _character_id: &str) -> bool {
        false
    }
    fn select(&self, _character_id: &str, _message: &str) -> Option<String> {
        None
    }
    fn update_usage(&self, _character_id: &str, _emoji_id: &str) {}
}
pub struct Emojis;

// 此处后续由重写版 emojis 系统替换
impl EmojisStub for Emojis {}

// 11. proactive
pub trait ProactiveStub {
    fn tick(&self, _character_id: &str) {}
}
pub struct Proactive;

// 此处后续由重写版 proactive 系统替换
impl ProactiveStub for Proactive {}

// 12. social
pub trait SocialStub {
    fn observe(&self, _character_id: &str, _content: &str) {}
}
pub struct Social;

// 此处后续由重写版 social 系统替换
impl SocialStub for Social {}

// 13. backup
pub trait BackupStub {
    fn snapshot(&self) {}
}
pub struct Backup;

// 此处后续由重写版 backup 系统替换
impl BackupStub for Backup {}

// 14. store
pub trait StoreStub {
    fn get(&self, _key: &str) -> Option<Value> {
        None
    }
    fn set(&self, _key: &str, _value: &Value) {}
}
pub struct Store;

// 此处后续由重写版 store 系统替换
impl StoreStub for Store {}

// 15. notification
pub trait NotificationStub {
    fn dispatch(&self, _title: &str, _body: &str) {}
}
pub struct Notification;

// 此处后续由重写版 notification 系统替换
impl NotificationStub for Notification {}

pub struct Stubs {
    pub memory: Memory,
    pub learning: Learning,
    pub emotion: Emotion,
    pub knowledge: Knowledge,
    pub filter: Filter,
    pub music: Music,
    pub awareness: Awareness,
    pub tts: Tts,
    pub plugins: Plugins,
    pub emojis: Emojis,
    pub proactive: Proactive,
    pub social: Social,
    pub backup: Backup,
    pub store: Store,
    pub notification: Notification,
}

impl Stubs {
    pub fn new() -> Self {
        Self {
            memory: Memory::default(),
            learning: Learning,
            emotion: Emotion::default(),
            knowledge: Knowledge,
            filter: Filter,
            music: Music,
            awareness: Awareness,
            tts: Tts,
            plugins: Plugins,
            emojis: Emojis,
            proactive: Proactive,
            social: Social,
            backup: Backup,
            store: Store,
            notification: Notification,
        }
    }

    /// 仅供对账/自检：返回 15 个系统名，与 stubs.ts 清单一致。
    pub fn system_names() -> [&'static str; 15] {
        [
            "memory",
            "learning",
            "emotion",
            "knowledge",
            "filter",
            "music",
            "awareness",
            "tts",
            "plugins",
            "emojis",
            "proactive",
            "social",
            "backup",
            "store",
            "notification",
        ]
    }
}

impl Default for Stubs {
    fn default() -> Self {
        Self::new()
    }
}

pub fn emoji_config_storage_key(character_id: &str) -> String {
    format!("emoji.{}.config", character_id)
}

pub fn frequency_modes() -> HashMap<String, String> {
    let mut modes = HashMap::new();
    modes.insert("follow_user".to_string(), "跟随用户".to_string());
    modes.insert("every_message".to_string(), "每条消息".to_string());
    modes.insert("random".to_string(), "随机".to_string());
    modes
}
