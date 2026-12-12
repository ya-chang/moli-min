// neuromorphic-rp-memory → moli-min 文字记忆移植（NMAFC）。
// 只实现文字记忆：三层衰减 / LTP / REM 巩固 / 两级存储 / 倒排索引 /
// 融合检索 / 语义去重 / 快速路径 / token 预算 / 梦境整理 / 编号回溯。
// 不接入 LLM；不触碰情感、知识及其余 13 个系统。

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::RwLock;

use regex::Regex;
use serde::{Deserialize, Serialize};

use crate::engine::stubs::{MemoryContext, MemoryStub};
use crate::store::paths::safe_id;

// ---------------------------------------------------------------------------
// 策略参数（config.py 对照；TOKEN_BUDGET 按 moli-min 中文场景取 600）
// ---------------------------------------------------------------------------
pub const RECENT: usize = 15;
pub const RAW_MAX: usize = 500;
pub const LAMBDA_CORE: f64 = 0.0;
pub const LAMBDA_ACTIVE: f64 = 0.005;
pub const LAMBDA_EPHEMERAL: f64 = 0.69;
pub const ETA: f64 = 0.15;
pub const REM_INTERVAL: i64 = 10;
pub const K_PROMOTE: u32 = 10;
pub const CORE_DEMOTE_K: i64 = 50;
pub const COMPRESS_USE: u32 = 3;
pub const COMP_WIN: usize = 30;
pub const SUMMARY_UPDATE_INTERVAL: i64 = 50;
pub const DREAM_INTERVAL: i64 = 50;
pub const DREAM_MIN_INTERVAL: i64 = 20;
pub const DREAM_MAX_INTERVAL: i64 = 100;
pub const TOP_K: usize = 5;
pub const RAW_TOP_K: usize = 8;
pub const KW_WEIGHT: f64 = 0.5;
pub const COS_WEIGHT: f64 = 1.5;
pub const IMP_WEIGHT: f64 = 0.1;
pub const K_WEIGHT: f64 = 0.05;
pub const TOKEN_BUDGET: usize = 600;
pub const SUMMARY_CHAR_CAP: usize = 100;
/// 单条检索命中的字符上限：命中条目永不裁剪数量，但限制单条长度以免挤爆预算。
pub const RELEVANT_CHAR_CAP: usize = 120;
pub const MEM_DEDUP_THRESHOLD: f64 = 0.80;
pub const VEC_DIM: usize = 256;
pub const COS_MIN: f64 = 0.05;
pub const LOCAL_SUMMARY_MAX_CHARS: usize = 120;
pub const MIN_KW_COMP: usize = 2;
pub const STOP_CHARS: &str =
    "的第件事详细内容回应我们你们他她它们和与及或是在有没不也都很就还要去来能会做说看给带";

pub const TAU_CORE: u8 = 0;
pub const TAU_ACTIVE: u8 = 1;
pub const TAU_EPHEMERAL: u8 = 2;

const RECALL_HINTS: &[&str] = &[
    "还记得", "记得吗", "之前", "上次", "说过", "那个", "之前说", "之前聊", "之前提",
    "你说过", "我们说", "约定", "他", "她", "它", "那件事", "那个人", "为什么", "怎么",
    "后来", "然后呢", "继续说", "那时候", "那时候的事", "当时", "从前", "早先", "之前的事",
    "那回", "那阵", "上次聊的", "之前聊的", "提到的", "说过的",
];
const NO_RECALL_PATTERNS: &[&str] = &[
    "^(你好|嗨|哈喽|hi|hello|早|晚安|再见|拜拜|谢谢|感谢)",
    "(?i)^(好的|嗯|哦|啊|哦哦|嗯嗯|ok|okay)",
    "^(在吗|在么|在不在)",
    "^(继续|好的吧|知道了)",
];
const RECALL_QUESTION_WORDS: &[&str] = &[
    "怎么", "为什么", "如何", "哪", "哪个", "什么时候", "在哪", "哪里", "多少", "怎样",
];
const RECALL_PAST_REFS: &[&str] = &[
    "后来", "然后", "接着", "再然后", "最后", "结果怎样", "怎么样了", "后来呢",
];
const VAGUE_REFS: &[&str] = &[
    "那时候", "那回", "当时", "从前", "早先", "之前的事", "提到的", "说过的", "聊过的",
];

// ---------------------------------------------------------------------------
// 数据结构
// ---------------------------------------------------------------------------
fn one() -> f64 {
    1.0
}
fn five() -> i32 {
    5
}
fn active_tau() -> u8 {
    TAU_ACTIVE
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RawMessage {
    pub id: i64,
    pub r: String,
    pub c: String,
    pub ts: i64,
    #[serde(rename = "use", default)]
    pub uses: u32,
    #[serde(default)]
    pub lr: i64,
}

/// sum / mem 两个桶共用同一条目结构；缺失字段按上游默认值反序列化。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Entry {
    pub c: String,
    #[serde(default)]
    pub cat: String,
    #[serde(default)]
    pub from: i64,
    #[serde(default)]
    pub to: i64,
    #[serde(default)]
    pub src_ids: Vec<i64>,
    #[serde(default)]
    pub seq: usize,
    #[serde(default)]
    pub ts: i64,
    #[serde(default = "one")]
    pub w: f64,
    #[serde(default)]
    pub k: u32,
    #[serde(default = "active_tau")]
    pub tau: u8,
    /// 可读层级名；持久化时由 tau 同步（CoreAnchor/ActiveContext/EphemeralState）。
    #[serde(default)]
    pub layer: String,
    #[serde(default)]
    pub lr: i64,
    #[serde(default = "five")]
    pub imp: i32,
    #[serde(default)]
    pub lu: i64,
    #[serde(default)]
    pub state: String,
}

pub fn layer_name(tau: u8) -> &'static str {
    match tau {
        TAU_CORE => "CoreAnchor",
        TAU_EPHEMERAL => "EphemeralState",
        _ => "ActiveContext",
    }
}

fn sync_layers(sess: &mut SessionMemory) {
    for item in sess.sum.iter_mut().chain(sess.mem.iter_mut()) {
        item.layer = layer_name(item.tau).to_string();
    }
}

impl Entry {
    pub fn new_memory(category: &str, content: &str, importance: i32, cur: i64) -> Self {
        Self {
            c: content.to_string(),
            cat: category.to_string(),
            from: 0,
            to: 0,
            src_ids: Vec::new(),
            seq: 0,
            ts: now(),
            w: 1.0,
            k: 0,
            tau: TAU_ACTIVE,
            layer: layer_name(TAU_ACTIVE).to_string(),
            lr: cur,
            imp: importance,
            lu: now(),
            state: String::new(),
        }
    }

    pub fn new_summary(
        digest: &str,
        from: i64,
        to: i64,
        src_ids: Vec<i64>,
        seq: usize,
        cur: i64,
    ) -> Self {
        Self {
            c: digest.to_string(),
            cat: String::new(),
            from,
            to,
            src_ids,
            seq,
            ts: now(),
            w: 1.0,
            k: 0,
            tau: TAU_ACTIVE,
            layer: layer_name(TAU_ACTIVE).to_string(),
            lr: cur,
            imp: 5,
            lu: now(),
            state: "done".to_string(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct PersonaFile {
    persona: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct CompressedFile {
    #[serde(default)]
    sum: Vec<Entry>,
    #[serde(default)]
    mem: Vec<Entry>,
}

#[derive(Debug, Clone, Default)]
pub struct SessionMemory {
    pub persona: String,
    pub raw: Vec<RawMessage>,
    pub sum: Vec<Entry>,
    pub mem: Vec<Entry>,
    /// term → session_id → item_key（raw:{id} / sum:{idx} / mem:{idx}）
    pub index: BTreeMap<String, BTreeMap<String, Vec<String>>>,
}

impl SessionMemory {
    fn load(dir: &Path) -> Self {
        let mut out = Self::default();
        if let Ok(text) = fs::read_to_string(dir.join("persona.json")) {
            if let Ok(file) = serde_json::from_str::<PersonaFile>(&text) {
                out.persona = file.persona;
            }
        }
        if let Ok(text) = fs::read_to_string(dir.join("text/raw.json")) {
            if let Ok(raw) = serde_json::from_str::<Vec<RawMessage>>(&text) {
                out.raw = raw;
            }
        }
        if let Ok(text) = fs::read_to_string(dir.join("text/compressed.json")) {
            if let Ok(file) = serde_json::from_str::<CompressedFile>(&text) {
                out.sum = file.sum;
                out.mem = file.mem;
            }
        }
        if let Ok(text) = fs::read_to_string(dir.join("index.json")) {
            if let Ok(index) = serde_json::from_str(&text) {
                out.index = index;
            }
        }
        out
    }

    /// 写入路径只更新内存索引（save_index=false）；检索/梦境时统一落盘。
    fn persist(&mut self, dir: &Path, save_index: bool) -> std::io::Result<()> {
        sync_layers(self);
        fs::create_dir_all(dir.join("text"))?;
        write_json(
            &dir.join("persona.json"),
            &PersonaFile {
                persona: self.persona.clone(),
            },
        )?;
        write_json(&dir.join("text/raw.json"), &self.raw)?;
        write_json(
            &dir.join("text/compressed.json"),
            &CompressedFile {
                sum: self.sum.clone(),
                mem: self.mem.clone(),
            },
        )?;
        if save_index {
            write_json(&dir.join("index.json"), &self.index)?;
        }
        Ok(())
    }
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let bytes = serde_json::to_vec(value)
        .map_err(|error| std::io::Error::new(std::io::ErrorKind::InvalidData, error))?;
    let tmp = PathBuf::from(format!(
        "{}.tmp.{}",
        path.to_string_lossy(),
        std::process::id()
    ));
    fs::write(&tmp, &bytes)?;
    // Windows 上 rename 无法覆盖已存在文件，先移除目标（全程在 RwLock 内）。
    if path.exists() {
        fs::remove_file(path)?;
    }
    fs::rename(&tmp, path)
}

fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

fn truncate_chars(text: &str, cap: usize) -> String {
    text.chars().take(cap).collect()
}

/// 按标点断句，避免把词截断在中间。
fn truncate_smart(text: &str, cap: usize) -> String {
    let chars: Vec<char> = text.chars().collect();
    if chars.len() <= cap {
        return text.to_string();
    }
    let cut: Vec<char> = chars[..cap].to_vec();
    for punct in ['；', '，', '。', '！', '？', '、', '：'] {
        if let Some(pos) = cut.iter().rposition(|c| *c == punct) {
            if pos > cap / 2 {
                return cut[..=pos].iter().collect();
            }
        }
    }
    cut.into_iter().collect()
}

fn est_tokens(text: &str) -> usize {
    let n = text.chars().count() / 2;
    if n == 0 {
        1
    } else {
        n
    }
}

fn is_cjk(ch: char) -> bool {
    ('\u{4e00}'..='\u{9fff}').contains(&ch)
}

fn is_stop(ch: char) -> bool {
    STOP_CHARS.contains(ch)
}

// ---------------------------------------------------------------------------
// 本地向量：FNV-1a bigram 哈希，VEC_DIM=256，与 Python 版逐位一致
// ---------------------------------------------------------------------------
fn hash32(s: &str) -> u32 {
    let mut h: u32 = 2_166_136_261;
    for ch in s.chars() {
        h ^= ch as u32;
        h = h.wrapping_mul(16_777_619);
    }
    h
}

pub fn embed(text: &str) -> Vec<f32> {
    let normalized: String = text
        .chars()
        .filter(|c| !c.is_whitespace())
        .flat_map(|c| c.to_lowercase())
        .filter(|c| !is_stop(*c))
        .collect();
    let chars: Vec<char> = normalized.chars().collect();
    let mut vec = vec![0.0f32; VEC_DIM];
    for pair in chars.windows(2) {
        let key: String = pair.iter().collect();
        let idx = (hash32(&key) as usize) & (VEC_DIM - 1);
        vec[idx] += 1.0;
    }
    let norm: f32 = vec.iter().map(|v| v * v).sum::<f32>().sqrt();
    if norm > 0.0 {
        for v in &mut vec {
            *v /= norm;
        }
    }
    vec
}

pub fn cos(a: &[f32], b: &[f32]) -> f64 {
    a.iter()
        .zip(b.iter())
        .map(|(x, y)| (*x as f64) * (*y as f64))
        .sum()
}

fn ascii_words(content: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut current = String::new();
    for ch in content.chars() {
        if ch.is_ascii_alphanumeric() || ch == '_' {
            current.push(ch.to_ascii_lowercase());
        } else if !current.is_empty() {
            words.push(std::mem::take(&mut current));
        }
    }
    if !current.is_empty() {
        words.push(current);
    }
    words
}

fn meaningful_cjk(content: &str) -> Vec<char> {
    content.chars().filter(|c| is_cjk(*c) && !is_stop(*c)).collect()
}

/// 索引词：中文单字 + 双字短语 + 英文/数字词。
pub fn index_terms(content: &str) -> BTreeSet<String> {
    let mut terms = BTreeSet::new();
    for word in ascii_words(content) {
        terms.insert(word);
    }
    for ch in content.chars() {
        if is_cjk(ch) && !is_stop(ch) {
            terms.insert(ch.to_string());
        }
    }
    let chars = meaningful_cjk(content);
    for pair in chars.windows(2) {
        terms.push_pair(pair);
    }
    terms
}

trait PushPair {
    fn push_pair(&mut self, pair: &[char]);
}

impl PushPair for BTreeSet<String> {
    fn push_pair(&mut self, pair: &[char]) {
        self.insert(pair.iter().collect());
    }
}

/// 检索词：与索引词同源，但保留查询中的连续非停用字短语。
pub fn terms(query: &str) -> BTreeSet<String> {
    index_terms(query)
}

// ---------------------------------------------------------------------------
// 倒排索引
// ---------------------------------------------------------------------------
fn idx_add(sess: &mut SessionMemory, sid: &str, item_key: &str, content: &str) {
    let value = item_key.to_string();
    for term in index_terms(content) {
        let sessions = sess.index.entry(term).or_default();
        let keys = sessions.entry(sid.to_string()).or_default();
        if !keys.contains(&value) {
            keys.push(value.clone());
        }
    }
}

fn idx_remove(sess: &mut SessionMemory, sid: &str, item_key: &str) {
    let mut empty_terms = Vec::new();
    for (term, sessions) in sess.index.iter_mut() {
        let mut empty_sid = false;
        if let Some(keys) = sessions.get_mut(sid) {
            keys.retain(|key| key != item_key);
            empty_sid = keys.is_empty();
        }
        if empty_sid {
            sessions.remove(sid);
        }
        if sessions.is_empty() {
            empty_terms.push(term.clone());
        }
    }
    for term in empty_terms {
        sess.index.remove(&term);
    }
}

fn idx_remove_prefix(sess: &mut SessionMemory, sid: &str, prefix: &str) {
    let mut empty_terms = Vec::new();
    for (term, sessions) in sess.index.iter_mut() {
        let mut empty_sid = false;
        if let Some(keys) = sessions.get_mut(sid) {
            keys.retain(|key| !key.starts_with(prefix));
            empty_sid = keys.is_empty();
        }
        if empty_sid {
            sessions.remove(sid);
        }
        if sessions.is_empty() {
            empty_terms.push(term.clone());
        }
    }
    for term in empty_terms {
        sess.index.remove(&term);
    }
}

pub fn idx_candidates(sess: &SessionMemory, sid: &str, query_terms: &BTreeSet<String>) -> HashSet<String> {
    let mut expanded: BTreeSet<String> = query_terms.iter().cloned().collect();
    for term in query_terms {
        for ch in term.chars() {
            if is_cjk(ch) {
                expanded.insert(ch.to_string());
            }
        }
    }
    let mut candidates = HashSet::new();
    for term in expanded {
        if let Some(sessions) = sess.index.get(&term) {
            if let Some(keys) = sessions.get(sid) {
                for key in keys {
                    candidates.insert(key.clone());
                }
            }
        }
    }
    candidates
}

fn update_sum_index(sess: &mut SessionMemory, sid: &str, sums: &[Entry]) {
    idx_remove_prefix(sess, sid, "sum:");
    for (i, entry) in sums.iter().enumerate() {
        idx_add(sess, sid, &format!("sum:{}", i), &entry.c);
    }
}

fn rebuild_mem_index(sess: &mut SessionMemory, sid: &str) {
    idx_remove_prefix(sess, sid, "mem:");
    let entries = sess.mem.clone();
    for (i, entry) in entries.iter().enumerate() {
        idx_add(sess, sid, &format!("mem:{}", i), &entry.c);
    }
}

fn rebuild_index(sess: &mut SessionMemory, sid: &str) {
    for term in sess.index.keys().cloned().collect::<Vec<_>>() {
        if let Some(sessions) = sess.index.get_mut(&term) {
            sessions.remove(sid);
            if sessions.is_empty() {
                sess.index.remove(&term);
            }
        }
    }
    let raw = sess.raw.clone();
    let sums = sess.sum.clone();
    let mem = sess.mem.clone();
    for message in &raw {
        idx_add(sess, sid, &format!("raw:{}", message.id), &message.c);
    }
    for (i, entry) in sums.iter().enumerate() {
        idx_add(sess, sid, &format!("sum:{}", i), &entry.c);
    }
    for (i, entry) in mem.iter().enumerate() {
        idx_add(sess, sid, &format!("mem:{}", i), &entry.c);
    }
}

// ---------------------------------------------------------------------------
// NMAFC 核心：衰减 / LTP / REM 巩固 / 梦境
// ---------------------------------------------------------------------------
/// 单调轮次时钟：raw 是环形缓冲，len 达到 RAW_MAX 后会轮转变小，
/// 不能用 len/2 当累计轮数（会倒退震荡，令衰减/巩固/梦境时钟失效）。
/// RawMessage.id 自增且轮转保留最新消息，取尾部 id 即得单调时钟。
pub fn current_turn(sess: &SessionMemory) -> i64 {
    sess.raw.last().map(|m| m.id).unwrap_or(0)
}

/// w = e^(-λ_eff·Δt)，λ_eff = λ_base·e^(-η·k)
pub fn decay(tau: u8, k: u32, last_turn: i64, cur_turn: i64) -> f64 {
    let lambda = match tau {
        TAU_CORE => LAMBDA_CORE,
        TAU_EPHEMERAL => LAMBDA_EPHEMERAL,
        _ => LAMBDA_ACTIVE,
    };
    let lambda_eff = lambda * (-ETA * k as f64).exp();
    let dt = (cur_turn - last_turn).max(0) as f64;
    (-lambda_eff * dt).exp()
}

pub fn ltp(item: &mut Entry, cur_turn: i64) {
    item.w = 1.0;
    item.k = item.k.saturating_add(1);
    item.lr = cur_turn;
}

pub fn consolidate(sess: &mut SessionMemory, sid: &str) -> (u32, u32) {
    let cur = current_turn(sess);
    if cur == 0 || cur % REM_INTERVAL != 0 {
        return (0, 0);
    }
    let mut promoted = 0;
    let mut demoted = 0;
    for bucket in [&mut sess.sum, &mut sess.mem] {
        for item in bucket.iter_mut() {
            if item.tau == TAU_ACTIVE && item.k >= K_PROMOTE {
                item.tau = TAU_CORE;
                item.w = 1.0;
                promoted += 1;
            } else if item.tau == TAU_CORE && CORE_DEMOTE_K > 0 && cur - item.lr > CORE_DEMOTE_K {
                item.tau = TAU_ACTIVE;
                demoted += 1;
            }
        }
    }
    let _ = sid;
    (promoted, demoted)
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct DreamReport {
    pub turn: i64,
    pub merged: i64,
    pub pruned: i64,
    pub promoted: i64,
    pub summaries_before: i64,
    pub summaries_after: i64,
}

fn prune_bucket(items: &mut Vec<Entry>, cur: i64) -> i64 {
    let mut pruned = 0;
    let mut kept = Vec::with_capacity(items.len());
    for item in items.drain(..) {
        if item.tau == TAU_EPHEMERAL && decay(TAU_EPHEMERAL, item.k, item.lr, cur) < 0.05 {
            pruned += 1;
            continue;
        }
        kept.push(item);
    }
    *items = kept;
    pruned
}

fn merge_payload(old: &mut Entry, other: &Entry) {
    old.c = truncate_chars(&format!("{}；{}", old.c, other.c), 200);
    old.to = old.to.max(other.to);
    let mut ids = old.src_ids.clone();
    ids.extend(other.src_ids.iter().copied());
    ids.sort_unstable();
    ids.dedup();
    old.src_ids = ids;
    old.k = old.k.max(other.k);
    old.imp = old.imp.max(other.imp);
}

/// 后台静默整理：合并重叠区间 → 语义相似摘要合并 → 巩固晋升；报告不进对话 token。
pub fn dream(sess: &mut SessionMemory, sid: &str) -> DreamReport {
    let cur = current_turn(sess);
    let mut report = DreamReport {
        turn: cur,
        ..Default::default()
    };

    report.pruned += prune_bucket(&mut sess.sum, cur);
    report.pruned += prune_bucket(&mut sess.mem, cur);

    let mut sums = std::mem::take(&mut sess.sum);
    report.summaries_before = sums.len() as i64;

    if sums.len() > 1 {
        sums.sort_by(|a, b| (a.from, a.to).cmp(&(b.from, b.to)));
        let mut merged: Vec<Entry> = Vec::with_capacity(sums.len());
        for entry in sums {
            if let Some(last) = merged.last_mut() {
                if entry.from <= last.to + 1 {
                    merge_payload(last, &entry);
                    report.merged += 1;
                    continue;
                }
            }
            merged.push(entry);
        }
        sums = merged;
    }

    if sums.len() > 1 {
        let mut semantic: Vec<Entry> = Vec::with_capacity(sums.len());
        let mut used = HashSet::new();
        for i in 0..sums.len() {
            if used.contains(&i) {
                continue;
            }
            semantic.push(sums[i].clone());
            let base_vec = embed(&sums[i].c);
            for j in (i + 1)..sums.len() {
                if used.contains(&j) {
                    continue;
                }
                if cos(&base_vec, &embed(&sums[j].c)) >= MEM_DEDUP_THRESHOLD {
                    let last = semantic.last_mut().expect("semantic bucket not empty");
                    merge_payload(last, &sums[j]);
                    report.merged += 1;
                    used.insert(j);
                }
            }
        }
        sums = semantic;
    }

    for item in sums.iter_mut().chain(sess.mem.iter_mut()) {
        if item.tau == TAU_ACTIVE && item.k >= K_PROMOTE {
            item.tau = TAU_CORE;
            item.w = 1.0;
            report.promoted += 1;
        }
    }

    report.summaries_after = sums.len() as i64;
    sess.sum = sums.clone();
    update_sum_index(sess, sid, &sums);
    report
}

// ---------------------------------------------------------------------------
// 本地摘要与 8 类规则抽取（不调用 LLM）
// ---------------------------------------------------------------------------
const RULES: &[(&str, &[&str])] = &[
    (
        "设定",
        &[
            r"我是(.{1,20})",
            r"我叫(.{1,20})",
            r"我是(.{1,20})，(.{1,20})",
            r"本人是(.{1,20})",
        ],
    ),
    (
        "关系",
        &[
            r"(?:我们|我和他|她和)是(.{1,10})",
            r"(?:他|她)是(.{1,10})",
            r"(?:我们|我和)是(.{1,10})",
        ],
    ),
    (
        "承诺",
        &[
            r"(?:答应|约定|承诺|说好)(.{0,20})",
            r"(?:以后|接下来)(.{0,20})",
        ],
    ),
    (
        "情绪",
        &[
            r"(?:感到|觉得|心里)(.{1,15})",
            r"(?:开心|难过|生气|害怕|紧张|兴奋)(.{0,10})",
        ],
    ),
    (
        "事件",
        &[
            r"(?:去了|来到|到达)(.{1,15})",
            r"(?:讨论|商量|决定|安排)(.{1,15})",
            r"(?:发生|出事)(.{1,15})",
        ],
    ),
    (
        "喜好",
        &[
            r"(?:喜欢|爱好|爱)(.{1,15})",
            r"(?:不喜欢|讨厌|怕)(.{1,15})",
        ],
    ),
    (
        "时间",
        &[
            r"(?:明天|后天|下周|周末|下月|明年)(.{0,15})",
            r"(?:星期[一二三四五六日]|周[一二三四五六日])(.{0,15})",
        ],
    ),
    (
        "地点",
        &[r"(?:去|到|在)(.{1,15}?(?:海边|山|城|园|馆|店|街|湖|林|谷))"],
    ),
];

/// 捕获片段首尾可能出现的标点（与 STOP_CHARS 一起用于清理规则抽取的碎片）。
const CAPTURE_EDGE_PUNCT: &str =
    "，。！？；：、“”‘’「」『』【】《》〈〉（）()〔〕…—-·,.!?;:()[]{}\"'`~ ";

/// 清理规则抽取的捕获片段：丢掉「的颜色」「的，对吧。」这类分词碎片。
/// 规则：首尾剥掉标点与停用字；剩余实义字（非停用中文 / 英文数字）少于 2 个丢弃；
/// 原片段以标点或停用字开头（截在词中间的碎片）时，要求实义字不少于 3 个。
fn clean_captured(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let starts_junk = trimmed
        .chars()
        .next()
        .map(|c| is_stop(c) || CAPTURE_EDGE_PUNCT.contains(c))
        .unwrap_or(true);
    let cleaned: String = trimmed
        .trim_matches(|c: char| is_stop(c) || CAPTURE_EDGE_PUNCT.contains(c))
        .to_string();
    if cleaned.chars().count() < 2 {
        return None;
    }
    let meaningful = cleaned
        .chars()
        .filter(|c| (is_cjk(*c) && !is_stop(*c)) || c.is_ascii_alphanumeric())
        .count();
    if meaningful < 2 || (starts_junk && meaningful < 3) {
        return None;
    }
    Some(cleaned)
}

pub fn local_extract(texts: &[String]) -> Vec<(String, String, i32)> {
    let mut found: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for text in texts {
        for (category, patterns) in RULES {
            for pattern in *patterns {
                if let Ok(re) = Regex::new(pattern) {
                    for captures in re.captures_iter(text) {
                        for part in captures.iter().skip(1).flatten() {
                            // 回归修复：分词碎片（如「的颜色」「的，对吧。」）不再进压缩记忆桶
                            if let Some(value) = clean_captured(part.as_str()) {
                                found
                                    .entry((*category).to_string())
                                    .or_default()
                                    .insert(value);
                            }
                        }
                    }
                }
            }
        }
    }
    found
        .into_iter()
        .map(|(category, values)| (category, values.into_iter().collect::<Vec<_>>().join("；"), 5))
        .collect()
}

/// 按句分割、信息密度排序、过滤纯语气句，截断到 120 字。
pub fn local_summary(texts: &[String]) -> String {
    let mut sentences = Vec::new();
    for text in texts {
        for part in text.split(['。', '！', '？', '；', '\n']) {
            let cleaned = part.trim().trim_end_matches(['：', ':']);
            if !cleaned.is_empty() {
                sentences.push(cleaned.to_string());
            }
        }
    }
    let mut scored: Vec<(usize, String)> = Vec::new();
    for sentence in sentences {
        let density = sentence.chars().filter(|c| is_cjk(*c) && !is_stop(*c)).count();
        if density >= 2 {
            scored.push((density, sentence));
        }
    }
    scored.sort_by(|a, b| b.0.cmp(&a.0));
    truncate_chars(
        &scored
            .into_iter()
            .map(|(_, sentence)| sentence)
            .collect::<Vec<_>>()
            .join("；"),
        LOCAL_SUMMARY_MAX_CHARS,
    )
}

fn update_summaries(sess: &mut SessionMemory, sid: &str, cur: i64) {
    let _ = cur;
    if sess.sum.is_empty() || sess.sum.len() > 50 {
        return;
    }
    let recent: Vec<RawMessage> = sess.raw.iter().rev().take(RECENT).cloned().collect();
    if recent.is_empty() {
        return;
    }
    let recent_text: String = recent.iter().map(|m| m.c.as_str()).collect::<Vec<_>>().join(" ");
    let recent_lines: Vec<String> = recent.iter().map(|m| m.c.clone()).collect();
    let new_part = local_summary(&recent_lines);

    for i in 0..sess.sum.len() {
        if sess.sum[i].state != "done" || sess.sum[i].c.chars().count() >= LOCAL_SUMMARY_MAX_CHARS {
            continue;
        }
        let theme: BTreeSet<char> = sess.sum[i]
            .c
            .chars()
            .filter(|c| is_cjk(*c) && !is_stop(*c))
            .collect();
        if theme.is_empty() || !theme.iter().any(|c| recent_text.contains(*c)) {
            continue;
        }
        let combined = truncate_chars(
            &format!("{}；{}", sess.sum[i].c, new_part),
            LOCAL_SUMMARY_MAX_CHARS,
        );
        if combined != sess.sum[i].c {
            sess.sum[i].c = combined.clone();
            idx_add(sess, sid, &format!("sum:{}", i), &combined);
        }
    }
}

// ---------------------------------------------------------------------------
// 条目写入 / 语义去重 / 编号回溯
// ---------------------------------------------------------------------------
pub fn store_memory(
    sess: &mut SessionMemory,
    sid: &str,
    category: &str,
    content: &str,
    importance: i32,
    action: &str,
    old_content: Option<&str>,
    cur: i64,
) {
    let content = content.trim();
    if content.is_empty() {
        return;
    }
    if action == "delete" {
        sess.mem.retain(|item| item.c != content);
        rebuild_mem_index(sess, sid);
        return;
    }
    if action == "update" {
        if let Some(old) = old_content {
            sess.mem.retain(|item| item.c != old);
            rebuild_mem_index(sess, sid);
        }
    }
    let vec_c = embed(content);
    for item in sess.mem.iter_mut() {
        if cos(&vec_c, &embed(&item.c)) >= MEM_DEDUP_THRESHOLD {
            item.imp = item.imp.max(importance);
            ltp(item, cur); // 语义命中同样触发 LTP
            return;
        }
    }
    let entry = Entry::new_memory(category, content, importance, cur);
    idx_add(sess, sid, &format!("mem:{}", sess.mem.len()), &entry.c);
    sess.mem.push(entry);
}

pub fn get_original<'a>(sess: &'a SessionMemory, src_id: i64) -> Option<&'a RawMessage> {
    sess.raw.iter().find(|m| m.id == src_id)
}

pub fn locate_compressed<'a>(sess: &'a SessionMemory, src_id: i64) -> Option<(usize, &'a Entry)> {
    sess.sum
        .iter()
        .enumerate()
        .find(|(_, entry)| entry.src_ids.contains(&src_id))
}

pub fn list_compressed_ids(sess: &SessionMemory) -> BTreeMap<i64, (usize, i64, i64)> {
    let mut result = BTreeMap::new();
    for entry in &sess.sum {
        for src_id in &entry.src_ids {
            result.insert(*src_id, (entry.seq, entry.from, entry.to));
        }
    }
    result
}

// ---------------------------------------------------------------------------
// 融合检索
// ---------------------------------------------------------------------------
#[derive(Debug, Clone)]
pub struct Hit {
    pub content: String,
    pub imp: i32,
    pub k: u32,
    pub tau: u8,
    pub kind: String,
    pub id: Option<i64>,
    pub role: Option<String>,
    pub used: u32,
}

fn keyword_score(content: &str, query_terms: &BTreeSet<String>) -> f64 {
    let lower = content.to_lowercase();
    let phrase_hits = query_terms
        .iter()
        .filter(|term| term.chars().count() >= 2 && lower.contains(term.as_str()))
        .count();
    let char_hits = query_terms
        .iter()
        .filter(|term| term.chars().count() == 1 && lower.contains(term.as_str()))
        .count();
    phrase_hits as f64 * 2.0 + char_hits as f64 * 0.5
}

pub fn score(
    content: &str,
    query_terms: &BTreeSet<String>,
    vec_q: &[f32],
    item: &Entry,
    cur_turn: i64,
) -> f64 {
    let kw = keyword_score(content, query_terms);
    let cos_sim = cos(vec_q, &embed(content));
    if kw == 0.0 && cos_sim < COS_MIN {
        return 0.0;
    }
    let weight = decay(item.tau, item.k, item.lr, cur_turn);
    kw * KW_WEIGHT * weight
        + cos_sim * COS_WEIGHT
        + item.imp as f64 * IMP_WEIGHT
        + item.k as f64 * K_WEIGHT
}

fn search_comp(
    sess: &SessionMemory,
    sid: &str,
    query_terms: &BTreeSet<String>,
    vec_q: &[f32],
    top_k: usize,
) -> Vec<Hit> {
    let cur = current_turn(sess);
    let candidates = idx_candidates(sess, sid, query_terms);
    let mut scored: Vec<(f64, Hit)> = Vec::new();

    for (i, entry) in sess.sum.iter().enumerate() {
        if !candidates.is_empty() && !candidates.contains(&format!("sum:{}", i)) {
            continue;
        }
        let value = score(&entry.c, query_terms, vec_q, entry, cur);
        if value > 0.0 {
            scored.push((
                value,
                Hit {
                    content: entry.c.clone(),
                    imp: entry.imp,
                    k: entry.k,
                    tau: entry.tau,
                    kind: "summary".to_string(),
                    id: None,
                    role: None,
                    used: 0,
                },
            ));
        }
    }
    for (i, entry) in sess.mem.iter().enumerate() {
        if !candidates.is_empty() && !candidates.contains(&format!("mem:{}", i)) {
            continue;
        }
        let value = score(&entry.c, query_terms, vec_q, entry, cur);
        if value > 0.0 {
            scored.push((
                value,
                Hit {
                    content: entry.c.clone(),
                    imp: entry.imp,
                    k: entry.k,
                    tau: entry.tau,
                    kind: "memory".to_string(),
                    id: None,
                    role: None,
                    used: 0,
                },
            ));
        }
    }
    scored.sort_by(|a, b| b.0.total_cmp(&a.0));
    scored.into_iter().take(top_k).map(|(_, hit)| hit).collect()
}

fn search_raw(
    sess: &SessionMemory,
    sid: &str,
    query_terms: &BTreeSet<String>,
    vec_q: &[f32],
    top_k: usize,
) -> Vec<Hit> {
    let cur = current_turn(sess);
    let candidates = idx_candidates(sess, sid, query_terms);
    let mut scored: Vec<(f64, Hit)> = Vec::new();
    for message in &sess.raw {
        let key = format!("raw:{}", message.id);
        if !candidates.is_empty() && !candidates.contains(&key) {
            continue;
        }
        let kw = keyword_score(&message.c, query_terms);
        let cos_sim = cos(vec_q, &embed(&message.c));
        if kw == 0.0 && cos_sim < COS_MIN {
            continue;
        }
        let last = if message.lr != 0 {
            message.lr
        } else {
            (message.id - 1) / 2
        };
        let weight = decay(TAU_ACTIVE, message.uses, last, cur);
        let value = (kw * KW_WEIGHT + cos_sim * COS_WEIGHT) * weight;
        if value > 0.0 {
            scored.push((
                value,
                Hit {
                    content: message.c.clone(),
                    imp: 5,
                    k: message.uses,
                    tau: TAU_ACTIVE,
                    kind: "raw".to_string(),
                    id: Some(message.id),
                    role: Some(message.r.clone()),
                    used: message.uses,
                },
            ));
        }
    }
    scored.sort_by(|a, b| b.0.total_cmp(&a.0));
    scored.into_iter().take(top_k).map(|(_, hit)| hit).collect()
}

fn compress_entries(sess: &mut SessionMemory, sid: &str, message_ids: &[i64], cur: i64) {
    for id in message_ids {
        let messages: Vec<RawMessage> = sess.raw.iter().filter(|m| m.id == *id).cloned().collect();
        if messages.is_empty() {
            continue;
        }
        let texts: Vec<String> = messages
            .iter()
            .map(|m| format!("{}: {}", m.r, m.c))
            .collect();
        let digest = local_summary(&texts);
        let seq = sess.sum.len() + 1;
        let entry = Entry::new_summary(
            &digest,
            *id,
            *id,
            messages.iter().map(|m| m.id).collect(),
            seq,
            cur,
        );
        idx_add(sess, sid, &format!("sum:{}", sess.sum.len()), &entry.c);
        sess.sum.push(entry);
        for (category, content, importance) in local_extract(&texts) {
            store_memory(
                sess,
                sid,
                &category,
                &content,
                importance,
                "add",
                None,
                cur,
            );
        }
    }
}

fn bump_use(sess: &mut SessionMemory, hits: &mut [Hit], cur: i64) {
    for hit in hits.iter_mut() {
        if let Some(id) = hit.id {
            if let Some(message) = sess.raw.iter_mut().find(|m| m.id == id) {
                message.uses = message.uses.saturating_add(1);
                message.lr = cur;
                // 与上游一致：_bump_use 就地改写命中项，供后续压缩阈值判断。
                hit.used = message.uses;
            }
        }
    }
}

fn maybe_compress(sess: &mut SessionMemory, sid: &str, hits: &[Hit], cur: i64) {
    let ids: Vec<i64> = hits
        .iter()
        .filter(|hit| hit.used >= COMPRESS_USE)
        .filter_map(|hit| hit.id)
        .take(COMP_WIN)
        .collect();
    compress_entries(sess, sid, &ids, cur);
}

pub fn retrieve_text(
    sess: &mut SessionMemory,
    sid: &str,
    query: &str,
    vec_q: &[f32],
) -> (Vec<Hit>, Option<String>) {
    let query_terms = terms(query);
    let cur = current_turn(sess);

    let hits = search_comp(sess, sid, &query_terms, vec_q, TOP_K);
    if !hits.is_empty() {
        for hit in &hits {
            for item in sess.sum.iter_mut().chain(sess.mem.iter_mut()) {
                if item.c == hit.content {
                    ltp(item, cur);
                    item.lu = now();
                }
            }
        }
        consolidate(sess, sid);
        return (hits, Some("compressed".to_string()));
    }

    let mut hits = search_raw(sess, sid, &query_terms, vec_q, RAW_TOP_K);
    if !hits.is_empty() {
        bump_use(sess, &mut hits, cur);
        maybe_compress(sess, sid, &hits, cur);
        consolidate(sess, sid);
        return (hits, Some("raw".to_string()));
    }
    (Vec::new(), None)
}

fn add_text(sess: &mut SessionMemory, sid: &str, role: &str, content: &str) {
    let id = sess.raw.last().map(|m| m.id + 1).unwrap_or(1);
    sess.raw.push(RawMessage {
        id,
        r: role.to_string(),
        c: content.to_string(),
        ts: now(),
        uses: 0,
        lr: 0,
    });
    idx_add(sess, sid, &format!("raw:{}", id), content);

    let cur = current_turn(sess);
    if sess.raw.len() > RAW_MAX {
        let keep_recent = RAW_MAX / 2;
        let split = sess.raw.len() - keep_recent;
        let mut old: Vec<RawMessage> = sess.raw[..split].to_vec();
        let recent: Vec<RawMessage> = sess.raw[split..].to_vec();
        old.sort_by_key(|m| (m.uses, m.id));
        let drop_count = old.len() / 2;
        let to_drop: Vec<i64> = old[..drop_count].iter().map(|m| m.id).collect();
        for id in &to_drop {
            let can_compress = sess
                .raw
                .iter()
                .find(|m| m.id == *id)
                .map(|m| m.uses >= COMPRESS_USE)
                .unwrap_or(false);
            if can_compress {
                compress_entries(sess, sid, &[*id], cur);
            }
            idx_remove(sess, sid, &format!("raw:{}", id));
        }
        let mut keep = old[drop_count..].to_vec();
        keep.extend(recent);
        keep.sort_by_key(|m| m.id);
        sess.raw = keep;
        // 轮转后重建一次索引，防止压缩桶新增条目与摘要索引漂移。
        rebuild_index(sess, sid);
    }

    if cur > 0 && cur % SUMMARY_UPDATE_INTERVAL == 0 {
        update_summaries(sess, sid, cur);
    }
    let count = sess.raw.len();
    let dream_interval = if count < 100 {
        DREAM_MIN_INTERVAL
    } else if count < 500 {
        DREAM_INTERVAL
    } else {
        DREAM_MAX_INTERVAL
    };
    if cur > 0 && cur % dream_interval == 0 {
        dream(sess, sid);
    }
}

// ---------------------------------------------------------------------------
// 快速路径与 token 预算
// ---------------------------------------------------------------------------
pub fn should_recall(message: &str) -> bool {
    if RECALL_HINTS.iter().any(|hint| message.contains(hint)) {
        return true;
    }
    let trimmed = message.trim();
    if trimmed.chars().count() <= 6 {
        for pattern in NO_RECALL_PATTERNS {
            if Regex::new(pattern)
                .map(|re| re.is_match(trimmed))
                .unwrap_or(false)
            {
                return false;
            }
        }
    }
    if local_recall_heuristic(trimmed) {
        return true;
    }
    if VAGUE_REFS.iter().any(|word| trimmed.contains(word)) {
        return true;
    }
    // 无 LLM 判断路径：不确定即不回忆。
    false
}

fn local_recall_heuristic(message: &str) -> bool {
    if message.chars().count() < 8 {
        return false;
    }
    let has_question = RECALL_QUESTION_WORDS.iter().any(|word| message.contains(word));
    let has_past = RECALL_PAST_REFS.iter().any(|word| message.contains(word));
    if has_question && has_past {
        return true;
    }
    has_question && message.chars().count() >= 12
}

/// 检索命中条目全部保留（永不裁），但单条内容按 RELEVANT_CHAR_CAP 截断，
/// 避免个别超长消息吃掉全部预算；摘要逐条按标点截断，最近对话逐条淘汰。
pub fn fit_budget(
    relevant: Vec<String>,
    summaries: Vec<String>,
    recent: Vec<String>,
) -> (Vec<String>, Vec<String>, Vec<String>) {
    let relevant: Vec<String> = relevant
        .into_iter()
        .map(|line| truncate_smart(&line, RELEVANT_CHAR_CAP))
        .collect();
    let mut used: usize = relevant.iter().map(|line| est_tokens(line)).sum();
    let mut kept_summaries = Vec::new();
    for line in summaries {
        let truncated = truncate_smart(&line, SUMMARY_CHAR_CAP);
        let cost = est_tokens(&truncated);
        if used + cost <= TOKEN_BUDGET {
            kept_summaries.push(truncated);
            used += cost;
        } else {
            break;
        }
    }
    let mut kept_recent = Vec::new();
    for line in recent {
        let cost = est_tokens(&line);
        if used + cost <= TOKEN_BUDGET {
            kept_recent.push(line);
            used += cost;
        } else {
            break;
        }
    }
    (relevant, kept_summaries, kept_recent)
}

// ---------------------------------------------------------------------------
// Memory：全局单例内部的按角色隔离状态
// ---------------------------------------------------------------------------
pub type Embedder = fn(&str) -> Vec<f32>;

pub struct Memory {
    sessions: RwLock<HashMap<String, SessionMemory>>,
    current: RwLock<String>,
    embedder: RwLock<Option<Embedder>>,
    base: PathBuf,
}

impl Default for Memory {
    fn default() -> Self {
        // paths 未初始化时退到系统临时目录，绝不写项目内 data/。
        let base = if crate::store::paths::is_initialized() {
            crate::store::paths::memory_dir()
        } else {
            std::env::temp_dir().join("moli-min-memory")
        };
        Self::with_base(base)
    }
}

impl Memory {
    pub fn with_base(base: PathBuf) -> Self {
        Self {
            sessions: RwLock::new(HashMap::new()),
            current: RwLock::new("default".to_string()),
            embedder: RwLock::new(None),
            base,
        }
    }

    pub fn set_embedder(&self, embedder: Embedder) {
        *self.embedder.write().expect("embedder RwLock poisoned") = Some(embedder);
    }

    pub fn embed(&self, text: &str) -> Vec<f32> {
        let guard = self.embedder.read().expect("embedder RwLock poisoned");
        if let Some(custom) = *guard {
            return custom(text);
        }
        embed(text)
    }

    fn dir_for(&self, id: &str) -> PathBuf {
        self.base.join(safe_id(id))
    }

    pub fn current_character(&self) -> String {
        self.current
            .read()
            .expect("current character RwLock poisoned")
            .clone()
    }

    fn with_session_inner<F, R>(&self, id: &str, f: F, save_index: bool) -> R
    where
        F: FnOnce(&mut SessionMemory, &str) -> R,
    {
        let mut map = self.sessions.write().expect("memory sessions RwLock poisoned");
        let dir = self.dir_for(id);
        let session = map
            .entry(id.to_string())
            .or_insert_with(|| SessionMemory::load(&dir));
        let result = f(session, id);
        let _ = session.persist(&dir, save_index);
        result
    }

    /// 检索/梦境/审计路径：索引随结果一起落盘。
    fn with_session<F, R>(&self, id: &str, f: F) -> R
    where
        F: FnOnce(&mut SessionMemory, &str) -> R,
    {
        self.with_session_inner(id, f, true)
    }

    /// 写入路径：索引只更新内存，避免高频写盘。
    fn with_session_write<F, R>(&self, id: &str, f: F) -> R
    where
        F: FnOnce(&mut SessionMemory, &str) -> R,
    {
        self.with_session_inner(id, f, false)
    }

    pub fn mutate_session<F, R>(&self, id: &str, f: F) -> R
    where
        F: FnOnce(&mut SessionMemory) -> R,
    {
        self.with_session(id, |session, _| f(session))
    }

    pub fn set_persona(&self, id: &str, content: &str) {
        self.with_session_write(id, |session, _| session.persona = content.to_string());
    }

    pub fn record(&self, role: &str, content: &str) {
        let id = self.current_character();
        self.with_session_write(&id, |session, sid| add_text(session, sid, role, content));
    }

    pub fn retrieve(&self, query: &str) -> (Vec<Hit>, String) {
        let id = self.current_character();
        let vec_q = self.embed(query);
        self.with_session(&id, |session, sid| {
            let (hits, layer) = retrieve_text(session, sid, query, &vec_q);
            (hits, layer.unwrap_or_else(|| "none".to_string()))
        })
    }

    pub fn context(&self, query: &str) -> MemoryContext {
        let id = self.current_character();
        let recall = should_recall(query);
        let vec_q = self.embed(query);
        self.with_session(&id, |session, sid| {
            let (hits, _layer) = if recall {
                retrieve_text(session, sid, query, &vec_q)
            } else {
                (Vec::new(), None)
            };
            let relevant: Vec<String> = hits
                .iter()
                .map(|hit| {
                    let tag = if hit.kind == "raw" { "原文" } else { "压缩" };
                    format!("[{}·活跃{}] {}", tag, hit.k, hit.content)
                })
                .collect();

            let mut ranked: Vec<(f64, String)> = session
                .sum
                .iter()
                .map(|entry| {
                    (
                        entry.imp as f64 + entry.k as f64 * 0.05,
                        truncate_smart(&entry.c, SUMMARY_CHAR_CAP),
                    )
                })
                .collect();
            ranked.sort_by(|a, b| b.0.total_cmp(&a.0));
            let summaries: Vec<String> = ranked.into_iter().map(|(_, text)| text).collect();

            let recent: Vec<String> = session
                .raw
                .iter()
                .rev()
                .take(RECENT)
                .map(|message| format!("{}: {}", message.r, message.c))
                .collect();

            let (relevant, summaries, recent) = fit_budget(relevant, summaries, recent);
            MemoryContext {
                relevant_memories: relevant,
                summaries,
                recent_messages: recent,
            }
        })
    }

    pub fn flush(&self) {
        let mut map = self.sessions.write().expect("memory sessions RwLock poisoned");
        for (id, session) in map.iter_mut() {
            let _ = session.persist(&self.dir_for(id), true);
        }
    }

    pub fn raw_len(&self, id: &str) -> usize {
        self.with_session(id, |session, _| session.raw.len())
    }

    pub fn summaries(&self, id: &str) -> Vec<Entry> {
        self.with_session(id, |session, _| session.sum.clone())
    }

    pub fn memories(&self, id: &str) -> Vec<Entry> {
        self.with_session(id, |session, _| session.mem.clone())
    }

    pub fn original(&self, id: &str, src_id: i64) -> Option<RawMessage> {
        self.with_session(id, |session, _| get_original(session, src_id).cloned())
    }

    pub fn locate_compressed(&self, id: &str, src_id: i64) -> Option<(usize, Entry)> {
        self.with_session(id, |session, _| {
            locate_compressed(session, src_id).map(|(index, entry)| (index, entry.clone()))
        })
    }

    pub fn compressed_ids(&self, id: &str) -> BTreeMap<i64, (usize, i64, i64)> {
        self.with_session(id, |session, _| list_compressed_ids(session))
    }

    pub fn candidates(&self, id: &str, query_terms: &BTreeSet<String>) -> HashSet<String> {
        self.with_session(id, |session, sid| idx_candidates(session, sid, query_terms))
    }

    pub fn dream_report(&self, id: &str) -> DreamReport {
        self.with_session(id, |session, sid| dream(session, sid))
    }
}

impl MemoryStub for Memory {
    fn set_character(&self, id: &str) {
        *self.current.write().expect("current character RwLock poisoned") = id.to_string();
        // 预加载该角色会话，确保目录与文件在首条消息前就绪。
        self.with_session(id, |_, _| ());
    }

    fn add_message(&self, role: &str, content: &str) {
        self.record(role, content);
    }

    fn get_context(&self, query: &str) -> MemoryContext {
        self.context(query)
    }

    fn save(&self) {
        self.flush();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "moli-memory-port-{}-{}-{}",
            tag,
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn three_layer_decay_numbers() {
        assert!((decay(TAU_CORE, 0, 0, 10_000) - 1.0).abs() < 1e-12);
        assert!((decay(TAU_ACTIVE, 0, 0, 139) - 0.5).abs() < 0.01);
        assert!((decay(TAU_EPHEMERAL, 0, 0, 1) - 0.5).abs() < 0.01);
        let fresh = decay(TAU_ACTIVE, 0, 0, 139);
        let reinforced = decay(TAU_ACTIVE, 10, 0, 139);
        assert!(reinforced > fresh, "k=10 时衰减应显著变慢");
        assert!(decay(TAU_ACTIVE, 0, 20, 10) - 1.0 < 1e-12);
    }

    #[test]
    fn ltp_hit_resets_weight_increments_k_and_clock() {
        let mut entry = Entry::new_memory("关系", "测试记忆", 5, 0);
        entry.w = 0.3;
        entry.k = 2;
        entry.lr = 0;
        ltp(&mut entry, 7);
        assert_eq!(entry.w, 1.0);
        assert_eq!(entry.k, 3);
        assert_eq!(entry.lr, 7);
    }

    #[test]
    fn k_ten_promotes_active_to_core() {
        let dir = temp_dir("promote");
        let memory = Memory::with_base(dir);
        memory.set_character("promo");
        for i in 0..20 {
            memory.record("user", &format!("第{}轮对话", i));
        }
        memory.mutate_session("promo", |session| {
            let mut entry = Entry::new_summary("海边日出约定", 1, 2, vec![1, 2], 1, 0);
            entry.k = K_PROMOTE;
            session.sum.push(entry);
        });
        let (tau, weight) = memory.mutate_session("promo", |session| {
            let (promoted, _) = consolidate(session, "promo");
            assert_eq!(promoted, 1);
            (session.sum[0].tau, session.sum[0].w)
        });
        assert_eq!(tau, TAU_CORE);
        assert_eq!(weight, 1.0);
    }

    #[test]
    fn compression_keeps_original_and_src_ids_traceable() {
        let dir = temp_dir("trace");
        let memory = Memory::with_base(dir);
        memory.set_character("trace-character");
        memory.record("user", "我们约定一起去海边看日出");
        for _ in 0..3 {
            let (hits, layer) = memory.retrieve("还记得去海边的约定吗");
            assert!(!hits.is_empty());
            assert_eq!(layer, "raw");
        }
        let summaries = memory.summaries("trace-character");
        assert!(!summaries.is_empty(), "use>=3 后应生成压缩条目");
        assert!(summaries[0].src_ids.contains(&1));
        assert_eq!(memory.raw_len("trace-character"), 1, "压缩后原文必须保留");
        let original = memory.original("trace-character", 1).unwrap();
        assert!(original.c.contains("海边"));
        let (index, _) = memory.locate_compressed("trace-character", 1).unwrap();
        assert_eq!(index, 0);
        assert!(memory.compressed_ids("trace-character").contains_key(&1));
    }

    #[test]
    fn inverted_index_matches_single_chinese_character() {
        let dir = temp_dir("index");
        let memory = Memory::with_base(dir);
        memory.set_character("index-char");
        memory.record("user", "我们约定去海边看日出");
        let indexed = index_terms("海边日出");
        assert!(indexed.contains("海"));
        assert!(indexed.contains("边"));
        assert!(indexed.contains("日出"));
        let candidates = memory.candidates("index-char", &terms("海"));
        assert!(candidates.contains("raw:1"));
    }

    #[test]
    fn turn_clock_is_monotonic_across_rotation() {
        let dir = temp_dir("clock");
        let memory = Memory::with_base(dir);
        memory.set_character("clock");
        let mut last = 0;
        for i in 0..(RAW_MAX * 3) {
            memory.record("user", &format!("单调时钟消息 {}", i));
            let guard = memory.sessions.read().unwrap();
            let cur = current_turn(guard.get("clock").unwrap());
            drop(guard);
            assert!(cur >= last, "轮次时钟倒退: {} -> {}", last, cur);
            last = cur;
        }
        assert!(last >= (RAW_MAX * 3) as i64 - 1, "轮次未随消息累积: {}", last);
    }

    #[test]
    fn raw_rotation_never_exceeds_raw_max() {
        let dir = temp_dir("rotation");
        let memory = Memory::with_base(dir);
        memory.set_character("rotation");
        for i in 0..(RAW_MAX + 25) {
            memory.record("user", &format!("第{}条普通消息", i));
        }
        assert!(memory.raw_len("rotation") <= RAW_MAX);
        assert!(memory.raw_len("rotation") > RAW_MAX / 2);
    }

    #[test]
    fn semantic_dedup_threshold_merges_and_triggers_ltp() {
        let mut session = SessionMemory::default();
        store_memory(
            &mut session,
            "dedup",
            "关系",
            "我们约定去海边看日出",
            5,
            "add",
            None,
            0,
        );
        store_memory(
            &mut session,
            "dedup",
            "关系",
            "我们约定去海边看日出",
            9,
            "add",
            None,
            4,
        );
        assert_eq!(session.mem.len(), 1);
        assert_eq!(session.mem[0].k, 1);
        assert_eq!(session.mem[0].w, 1.0);
        assert_eq!(session.mem[0].lr, 4);
        assert_eq!(session.mem[0].imp, 9);
    }

    #[test]
    fn token_budget_trims_variable_parts_only() {
        let fixed = vec!["[原文·活跃0] 海边日出".to_string()];
        let summaries = vec!["这是一条很长很长的摘要内容，包含许多主题信息".repeat(20); 30];
        let recent = vec!["user: 这是一条很长很长的历史对话消息".repeat(20); 30];
        let (relevant, kept_summaries, kept_recent) =
            fit_budget(fixed.clone(), summaries, recent);
        assert_eq!(relevant, fixed);
        let total: usize = relevant
            .iter()
            .chain(kept_summaries.iter())
            .chain(kept_recent.iter())
            .map(|line| est_tokens(line))
            .sum();
        assert!(total <= TOKEN_BUDGET, "total={} budget={}", total, TOKEN_BUDGET);
        assert!(!kept_summaries.is_empty());
    }

    #[test]
    fn concurrent_writes_have_no_data_race() {
        let dir = temp_dir("concurrent");
        let memory = Arc::new(Memory::with_base(dir.clone()));
        memory.set_character("shared-character");
        let mut handles = Vec::new();
        for thread in 0..8 {
            let worker = Arc::clone(&memory);
            handles.push(std::thread::spawn(move || {
                for i in 0..20 {
                    worker.record("user", &format!("t{}-{}", thread, i));
                }
            }));
        }
        for handle in handles {
            handle.join().unwrap();
        }
        assert_eq!(memory.raw_len("shared-character"), 160);
        let reopened = Memory::with_base(dir);
        assert_eq!(reopened.raw_len("shared-character"), 160);
    }

    #[test]
    fn fast_path_intercepts_small_talk_and_recall_words() {
        assert!(!should_recall("你好"));
        assert!(!should_recall("嗯"));
        assert!(!should_recall("好的"));
        assert!(should_recall("还记得去海边的约定吗"));
    }

    #[test]
    fn dream_merges_overlapping_summaries() {
        let mut session = SessionMemory::default();
        for i in 1..=20 {
            session.raw.push(RawMessage {
                id: i,
                r: "user".to_string(),
                c: format!("第{}轮", i),
                ts: now(),
                uses: 0,
                lr: 0,
            });
        }
        session.sum.push(Entry::new_summary("海边日出计划", 1, 5, vec![1, 2, 3], 1, 0));
        session.sum.push(Entry::new_summary("海边日出细节", 4, 9, vec![3, 4, 5], 2, 0));
        let report = dream(&mut session, "dream");
        assert_eq!(report.summaries_before, 2);
        assert_eq!(report.summaries_after, 1);
        assert_eq!(report.merged, 1);
        assert!(session.sum[0].src_ids.contains(&3));
    }

    #[test]
    fn summary_extraction_uses_eight_categories() {
        let texts = vec![
            "我叫小雨，我们是最好的朋友".to_string(),
            "答应明天去海边，我很喜欢日出".to_string(),
        ];
        let extracted = local_extract(&texts);
        let categories: BTreeSet<String> = extracted
            .iter()
            .map(|(category, _, _)| category.clone())
            .collect();
        assert!(categories.contains("设定"));
        assert!(categories.contains("承诺"));
        assert!(categories.contains("喜好"));
        assert!(categories.contains("时间"));
    }

    /// 回归用例：分词碎片「的颜色」「的，对吧。」不得进压缩记忆桶（2026-12-12 交付审计发现）；
    /// 正常短捕获（如「日出」）必须保留。
    #[test]
    fn extraction_drops_tokenization_fragments() {
        let texts = vec![
            "她很开心的颜色。".to_string(),
            "别生气的，对吧。".to_string(),
        ];
        let extracted = local_extract(&texts);
        for (category, content, _) in &extracted {
            assert!(
                !content.contains("的颜色") && !content.contains("对吧"),
                "碎片混入 {} 桶：{}",
                category,
                content
            );
        }
        assert!(
            extracted.iter().all(|(_, content, _)| content != "的颜色" && content != "的，对吧。"),
            "碎片原文不得直接入库：{:?}",
            extracted
        );

        let keep = local_extract(&["我很喜欢日出".to_string()]);
        assert!(
            keep.iter().any(|(category, content, _)| category == "喜好" && content == "日出"),
            "正常短捕获应保留：{:?}",
            keep
        );
    }
}
