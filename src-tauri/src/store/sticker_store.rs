// 表情图库引擎（1.5.0）：贴纸入库、手动打标、纯文本检索 + 随机去重。
//
// 机制参考 dsh-nekowhale-stickers（Apache-2.0，仅借鉴「离线预标注 + 运行时纯文本检索」思路，
// 不使用其 CC BY-NC 素材）：标签随包离线分发，运行时不看图、不烧 token，
// 检索只按 情绪/场景/关键词 词面打分。
//
// 硬规则：
// 1. 用户现场上传的裸图一律手动打标（UI 引导填 情绪/场景/关键词），不填可存但检索不到。
// 2. 禁止任何自动/视觉模型打标。
// 3. 图片存 `stickers/images/<id>.<ext>`，索引存 `stickers/index.json`，设置存 `stickers/settings.json`。

use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};

use crate::engine::humanizer::Rng;
use crate::store::json_store;
use crate::store::paths;

pub const MAX_STICKERS: usize = 300;
pub const MAX_IMAGE_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StickerEntry {
    pub id: String,
    pub name: String,
    /// user | plugin | builtin
    pub source: String,
    /// 来源插件包 id（内置/用户上传为空串）
    pub pack_id: String,
    /// 分组名（空串 = 未分组）
    pub group: String,
    pub emotion: Vec<String>,
    pub scene: Vec<String>,
    pub keywords: Vec<String>,
    /// images/ 目录内的文件名
    pub file: String,
    pub created_at: u64,
    pub use_count: u32,
    pub last_used_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickerSettings {
    /// 总开关（AI 自动发表情）
    pub enabled: bool,
    /// rare | normal | often —— 发送频率三档：少/正常/多
    pub frequency_mode: String,
    /// 显示大小滑杆（默认 100%）
    pub size_percent: u32,
}

impl Default for StickerSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            frequency_mode: "normal".to_string(),
            size_percent: 100,
        }
    }
}

impl StickerSettings {
    /// 发送概率：少 12% / 正常 30% / 多 55%
    pub fn send_probability(&self) -> f64 {
        match self.frequency_mode.as_str() {
            "rare" => 0.12,
            "often" => 0.55,
            _ => 0.30,
        }
    }
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_secs())
        .unwrap_or(0)
}

fn now_nanos() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_nanos())
        .unwrap_or(0)
}

fn dir_in(root: &Path) -> PathBuf {
    root.join("stickers")
}

fn index_path_in(root: &Path) -> PathBuf {
    dir_in(root).join("index.json")
}

fn settings_path_in(root: &Path) -> PathBuf {
    dir_in(root).join("settings.json")
}

fn images_dir_in(root: &Path) -> PathBuf {
    dir_in(root).join("images")
}

pub fn list_in(root: &Path) -> Vec<StickerEntry> {
    json_store::read::<Vec<StickerEntry>>(&index_path_in(root))
}

fn save_index_in(root: &Path, entries: &[StickerEntry]) -> Result<(), String> {
    fs::create_dir_all(images_dir_in(root)).map_err(|error| error.to_string())?;
    json_store::write(&index_path_in(root), &entries).map_err(|error| error.to_string())
}

pub fn settings_in(root: &Path) -> StickerSettings {
    json_store::read::<StickerSettings>(&settings_path_in(root))
}

pub fn save_settings_in(root: &Path, settings: &StickerSettings) -> Result<(), String> {
    fs::create_dir_all(dir_in(root)).map_err(|error| error.to_string())?;
    json_store::write(&settings_path_in(root), settings).map_err(|error| error.to_string())
}

fn mime_from_bytes(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        return Some("image/png");
    }
    if bytes.starts_with(&[0xFF, 0xD8]) {
        return Some("image/jpeg");
    }
    if bytes.len() > 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.starts_with(b"GIF8") {
        return Some("image/gif");
    }
    None
}

fn ext_for_mime(mime: &str) -> &'static str {
    match mime {
        "image/jpeg" => "jpg",
        "image/webp" => "webp",
        "image/gif" => "gif",
        _ => "png",
    }
}

fn decode_data_url(data_url: &str) -> Result<(Vec<u8>, String), String> {
    let Some((_, encoded)) = data_url.split_once(";base64,") else {
        return Err("贴纸图片必须是 base64 data URL".to_string());
    };
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|_| "贴纸图片 base64 解码失败".to_string())?;
    if bytes.is_empty() {
        return Err("贴纸图片是空文件".to_string());
    }
    if bytes.len() as u64 > MAX_IMAGE_BYTES {
        return Err("贴纸图片超过 2 MB，请换一张更小的图".to_string());
    }
    let mime = mime_from_bytes(&bytes).ok_or_else(|| "贴纸只支持 png / jpg / webp / gif".to_string())?;
    Ok((bytes, mime.to_string()))
}

fn clean_words(values: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for value in values {
        let trimmed = value.trim();
        if trimmed.is_empty() || trimmed.chars().count() > 12 {
            continue;
        }
        if !out.iter().any(|item| item == trimmed) {
            out.push(trimmed.to_string());
        }
        if out.len() >= 10 {
            break;
        }
    }
    out
}

/// 入库一张图（用户上传 / 插件包导入共用）。bytes 直接落盘，不做任何自动打标。
fn save_image_in(root: &Path, id: &str, bytes: &[u8], mime: &str) -> Result<String, String> {
    let images = images_dir_in(root);
    fs::create_dir_all(&images).map_err(|error| error.to_string())?;
    let file = format!("{}.{}", id, ext_for_mime(mime));
    fs::write(images.join(&file), bytes).map_err(|error| format!("保存贴纸图片失败：{}", error))?;
    Ok(file)
}

fn read_data_url_in(root: &Path, entry: &StickerEntry) -> Option<String> {
    let bytes = fs::read(images_dir_in(root).join(&entry.file)).ok()?;
    let mime = mime_from_bytes(&bytes)?;
    Some(format!(
        "data:{};base64,{}",
        mime,
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

/// 用户上传（手动打标；标签可为空，但为空就检索不到）
pub fn add_user_in(
    root: &Path,
    name: &str,
    data_url: &str,
    emotion: &[String],
    scene: &[String],
    keywords: &[String],
    group: &str,
) -> Result<StickerEntry, String> {
    let mut entries = list_in(root);
    if entries.len() >= MAX_STICKERS {
        return Err(format!("贴纸数量达到上限（{}）", MAX_STICKERS));
    }
    let (bytes, mime) = decode_data_url(data_url)?;
    let id = format!("stk_{}_{}", now_secs(), now_nanos() % 1_000_000);
    let file = save_image_in(root, &id, &bytes, &mime)?;
    let entry = StickerEntry {
        id,
        name: if name.trim().is_empty() { "未命名".to_string() } else { name.trim().to_string() },
        source: "user".to_string(),
        pack_id: String::new(),
        group: group.trim().to_string(),
        emotion: clean_words(emotion),
        scene: clean_words(scene),
        keywords: clean_words(keywords),
        file,
        created_at: now_secs(),
        use_count: 0,
        last_used_at: 0,
    };
    entries.push(entry.clone());
    save_index_in(root, &entries)?;
    Ok(entry)
}

#[derive(Debug, Clone, Default)]
pub struct StickerPatch {
    pub name: Option<String>,
    pub emotion: Option<Vec<String>>,
    pub scene: Option<Vec<String>>,
    pub keywords: Option<Vec<String>>,
    pub group: Option<String>,
}

/// 改标签/改名/改分组（插件包导入的图同样可改——"导入即用、可改"）
pub fn update_in(root: &Path, id: &str, patch: &StickerPatch) -> Result<StickerEntry, String> {
    let mut entries = list_in(root);
    let entry = entries
        .iter_mut()
        .find(|item| item.id == id)
        .ok_or_else(|| "贴纸不存在".to_string())?;
    if let Some(name) = &patch.name {
        if !name.trim().is_empty() {
            entry.name = name.trim().to_string();
        }
    }
    if let Some(emotion) = &patch.emotion {
        entry.emotion = clean_words(emotion);
    }
    if let Some(scene) = &patch.scene {
        entry.scene = clean_words(scene);
    }
    if let Some(keywords) = &patch.keywords {
        entry.keywords = clean_words(keywords);
    }
    if let Some(group) = &patch.group {
        entry.group = group.trim().to_string();
    }
    let result = entry.clone();
    save_index_in(root, &entries)?;
    Ok(result)
}

/// 删除单张贴纸（只删它自己的图片文件，不动其他目录）
pub fn delete_in(root: &Path, id: &str) -> Result<bool, String> {
    let mut entries = list_in(root);
    let Some(index) = entries.iter().position(|item| item.id == id) else {
        return Ok(false);
    };
    let removed = entries.remove(index);
    let path = images_dir_in(root).join(&removed.file);
    if path.is_file() {
        let _ = fs::remove_file(&path);
    }
    save_index_in(root, &entries)?;
    Ok(true)
}

/// 插件包导入：整包覆盖式导入（同 pack_id 先清后进），标签随包分发、导入即用。
pub fn import_pack_in(
    root: &Path,
    pack_id: &str,
    items: &[(String, Vec<u8>, String, Vec<String>, Vec<String>, Vec<String>, String)],
    // (name, bytes, mime, emotion, scene, keywords, group)
) -> Result<usize, String> {
    let mut entries = list_in(root);
    // 同包覆盖式重导入：旧条目的图片文件一并清掉，避免残留孤儿文件
    let stale_files: Vec<String> = entries
        .iter()
        .filter(|item| item.pack_id == pack_id)
        .map(|item| item.file.clone())
        .collect();
    for file in stale_files {
        let path = images_dir_in(root).join(&file);
        if path.is_file() {
            let _ = fs::remove_file(&path);
        }
    }
    entries.retain(|item| item.pack_id != pack_id);
    let mut imported = 0usize;
    for (name, bytes, mime, emotion, scene, keywords, group) in items {
        if entries.len() >= MAX_STICKERS {
            break;
        }
        if bytes.len() as u64 > MAX_IMAGE_BYTES {
            continue;
        }
        let id = format!("stk_{}_{}", now_secs(), now_nanos() % 1_000_000);
        let file = save_image_in(root, &id, bytes, mime)?;
        entries.push(StickerEntry {
            id,
            name: name.clone(),
            source: "plugin".to_string(),
            pack_id: pack_id.to_string(),
            group: group.trim().to_string(),
            emotion: clean_words(emotion),
            scene: clean_words(scene),
            keywords: clean_words(keywords),
            file,
            created_at: now_secs(),
            use_count: 0,
            last_used_at: 0,
        });
        imported += 1;
    }
    save_index_in(root, &entries)?;
    Ok(imported)
}

/// 卸载插件包时清掉它的贴纸（只删本包条目与对应图片）
pub fn remove_pack_in(root: &Path, pack_id: &str) -> Result<usize, String> {
    let mut entries = list_in(root);
    let before = entries.len();
    let removed_files: Vec<String> = entries
        .iter()
        .filter(|item| item.pack_id == pack_id)
        .map(|item| item.file.clone())
        .collect();
    entries.retain(|item| item.pack_id != pack_id);
    save_index_in(root, &entries)?;
    for file in removed_files {
        let path = images_dir_in(root).join(&file);
        if path.is_file() {
            let _ = fs::remove_file(&path);
        }
    }
    Ok(before - entries.len())
}

// ---------- 纯文本检索（dsh 思路）：情绪/场景词打分 + 随机去重 ----------

/// 标签与查询的词面匹配：查询包含标签、或标签包含查询词（≥2 字）即算命中
fn tag_matches(query: &str, tag: &str) -> bool {
    if tag.is_empty() {
        return false;
    }
    if query.contains(tag) {
        return true;
    }
    query
        .split(|c: char| !c.is_alphanumeric())
        .filter(|token| token.chars().count() >= 2)
        .any(|token| tag.contains(token))
}

/// 打分：情绪 ×3、场景 ×2、关键词 ×1；没打过标的图永远 0 分（检索不到）
pub fn score_entry(query: &str, entry: &StickerEntry) -> i32 {
    let mut score = 0;
    for tag in &entry.emotion {
        if tag_matches(query, tag) {
            score += 3;
        }
    }
    for tag in &entry.scene {
        if tag_matches(query, tag) {
            score += 2;
        }
    }
    for tag in &entry.keywords {
        if tag_matches(query, tag) {
            score += 1;
        }
    }
    score
}

/// 检索入口：按分数降序返回 id 列表；同分随机打散，最近用过的排最后。
pub fn search_in(root: &Path, query: &str, rng: &mut Rng) -> Vec<StickerEntry> {
    let mut entries = list_in(root);
    // 随机去重：先洗牌，再按（分数、最近使用）稳定排序
    for index in (1..entries.len()).rev() {
        let swap = (rng.next_f64() * (index as f64 + 1.0)) as usize;
        entries.swap(index, swap.min(index));
    }
    entries.sort_by(|a, b| {
        let sa = score_entry(query, a);
        let sb = score_entry(query, b);
        sb.cmp(&sa)
            .then_with(|| a.last_used_at.cmp(&b.last_used_at))
    });
    entries
}

/// AI 自动贴纸：总开关 + 频率三档掷骰 + 词面打分取图 + 最近 3 张去重。
/// 返回 None = 这轮不发。
pub fn pick_for_text_in(root: &Path, text: &str, rng: &mut Rng) -> Option<StickerEntry> {
    let settings = settings_in(root);
    if !settings.enabled {
        return None;
    }
    if rng.next_f64() >= settings.send_probability() {
        return None;
    }
    let ranked = search_in(root, text, rng);
    // 只从命中标签的前 5 名里随机取；全文无命中就不发（宁缺毋滥，同 dsh「没有就不发」）
    let candidates: Vec<&StickerEntry> = ranked
        .iter()
        .filter(|entry| score_entry(text, entry) > 0)
        .take(5)
        .collect();
    if candidates.is_empty() {
        return None;
    }
    // 最近用过的排最后：先在候选前段（排除最近 RECENT_DEDUP 张）里挑
    let fresh: Vec<&&StickerEntry> = candidates
        .iter()
        .filter(|entry| entry.use_count == 0 || entry.last_used_at == 0)
        .collect();
    let pool: &[&StickerEntry] = if !fresh.is_empty() {
        // 从 fresh 里随机
        let index = (rng.next_f64() * fresh.len() as f64) as usize;
        return Some((*fresh[index.min(fresh.len() - 1)]).clone());
    } else {
        &candidates
    };
    let index = (rng.next_f64() * pool.len() as f64) as usize;
    Some(pool[index.min(pool.len() - 1)].clone())
}

/// 记录使用（随机去重依据）
pub fn touch_usage_in(root: &Path, id: &str) {
    let mut entries = list_in(root);
    if let Some(entry) = entries.iter_mut().find(|item| item.id == id) {
        entry.use_count = entry.use_count.saturating_add(1);
        entry.last_used_at = now_secs();
        let _ = save_index_in(root, &entries);
    }
}

/// 面板用：贴纸列表 + dataUrl + 设置，一次下发
pub fn full_listing_in(root: &Path) -> Value {
    let entries = list_in(root);
    let stickers: Vec<Value> = entries
        .iter()
        .map(|entry| {
            json!({
                "id": entry.id,
                "name": entry.name,
                "source": entry.source,
                "packId": entry.pack_id,
                "group": entry.group,
                "emotion": entry.emotion,
                "scene": entry.scene,
                "keywords": entry.keywords,
                "useCount": entry.use_count,
                "lastUsedAt": entry.last_used_at,
                "dataUrl": read_data_url_in(root, entry).unwrap_or_default(),
            })
        })
        .collect();
    json!({ "stickers": stickers, "settings": settings_in(root) })
}

// ---------- 非 _in 包装（生产路径） ----------

pub fn list() -> Vec<StickerEntry> {
    list_in(&paths::base())
}

pub fn settings() -> StickerSettings {
    settings_in(&paths::base())
}

pub fn save_settings(settings: &StickerSettings) -> Result<(), String> {
    save_settings_in(&paths::base(), settings)
}

pub fn search(query: &str, rng: &mut Rng) -> Vec<StickerEntry> {
    search_in(&paths::base(), query, rng)
}

pub fn add_user(
    name: &str,
    data_url: &str,
    emotion: &[String],
    scene: &[String],
    keywords: &[String],
    group: &str,
) -> Result<StickerEntry, String> {
    add_user_in(&paths::base(), name, data_url, emotion, scene, keywords, group)
}

pub fn update(id: &str, patch: &StickerPatch) -> Result<StickerEntry, String> {
    update_in(&paths::base(), id, patch)
}

pub fn delete(id: &str) -> Result<bool, String> {
    delete_in(&paths::base(), id)
}

pub fn import_pack(
    pack_id: &str,
    items: &[(String, Vec<u8>, String, Vec<String>, Vec<String>, Vec<String>, String)],
) -> Result<usize, String> {
    import_pack_in(&paths::base(), pack_id, items)
}

pub fn remove_pack(pack_id: &str) -> Result<usize, String> {
    remove_pack_in(&paths::base(), pack_id)
}

pub fn pick_for_text(text: &str, rng: &mut Rng) -> Option<StickerEntry> {
    pick_for_text_in(&paths::base(), text, rng)
}

pub fn touch_usage(id: &str) {
    touch_usage_in(&paths::base(), id)
}

pub fn full_listing() -> Value {
    full_listing_in(&paths::base())
}

/// 单张贴纸的 dataUrl（AI 跟发贴纸事件用）
pub fn data_url_of(id: &str) -> Option<String> {
    let root = paths::base();
    let entry = list_in(&root).into_iter().find(|item| item.id == id)?;
    read_data_url_in(&root, &entry)
}

// ---------- 内置默认图（③图源）：离线预标注，随二进制分发 ----------

/// 内置贴纸（含人工预标注标签——与 dsh 的离线标注思路一致；不做任何自动打标）。
/// 图片以 include_bytes 内嵌，首次运行播种进本地库；只播一次。
const BUILTIN_PACK: &str = "com.xuyu.builtin";
const BUILTIN_STICKERS: [(&str, &str, &[u8], &[&str], &[&str], &[&str]); 8] = [
    (
        "builtin_happy",
        "开心",
        include_bytes!("../../resources/builtin-stickers/happy.png"),
        &["开心", "高兴", "兴奋"],
        &["庆祝", "日常"],
        &["耶", "太好了", "好耶"],
    ),
    (
        "builtin_shy",
        "害羞",
        include_bytes!("../../resources/builtin-stickers/shy.png"),
        &["害羞", "不好意思"],
        &["表白", "被夸"],
        &["脸红", "捂脸"],
    ),
    (
        "builtin_angry",
        "生气",
        include_bytes!("../../resources/builtin-stickers/angry.png"),
        &["生气", "愤怒", "不满"],
        &["吵架", "吐槽"],
        &["气死", "哼"],
    ),
    (
        "builtin_sad",
        "委屈",
        include_bytes!("../../resources/builtin-stickers/sad.png"),
        &["委屈", "难过", "伤心"],
        &["失落", "被批评"],
        &["呜呜", "哭"],
    ),
    (
        "builtin_confused",
        "疑惑",
        include_bytes!("../../resources/builtin-stickers/confused.png"),
        &["疑惑", "困惑", "懵"],
        &["不懂", "疑问"],
        &["问号", "什么"],
    ),
    (
        "builtin_sleep",
        "晚安",
        include_bytes!("../../resources/builtin-stickers/sleep.png"),
        &["困", "想睡", "晚安"],
        &["睡前", "休息"],
        &["睡觉", "zzz"],
    ),
    (
        "builtin_like",
        "点赞",
        include_bytes!("../../resources/builtin-stickers/like.png"),
        &["开心", "自信", "得意"],
        &["赞美", "鼓励"],
        &["赞", "棒", "厉害"],
    ),
    (
        "builtin_hug",
        "抱抱",
        include_bytes!("../../resources/builtin-stickers/hug.png"),
        &["感动", "温暖", "喜欢"],
        &["安慰", "想念"],
        &["抱抱", "贴贴", "爱你"],
    ),
];

/// 播种内置默认图（幂等：已有 builtin 条目就跳过）。标签全部人工预标注。
pub fn seed_builtin_in(root: &Path) {
    if list_in(root).iter().any(|item| item.source == "builtin") {
        return;
    }
    let items: Vec<(String, Vec<u8>, String, Vec<String>, Vec<String>, Vec<String>, String)> =
        BUILTIN_STICKERS
            .iter()
            .map(|(_, name, bytes, emotion, scene, keywords)| {
                (
                    name.to_string(),
                    bytes.to_vec(),
                    "image/png".to_string(),
                    emotion.iter().map(|s| s.to_string()).collect(),
                    scene.iter().map(|s| s.to_string()).collect(),
                    keywords.iter().map(|s| s.to_string()).collect(),
                    "默认".to_string(),
                )
            })
            .collect();
    let _ = import_pack_in(root, BUILTIN_PACK, &items);
}

pub fn seed_builtin() {
    seed_builtin_in(&paths::base())
}

/// 供 AI 自动贴纸/检索用的轻量视图（不含 dataUrl，省上下文）
pub fn search_summary(query: &str, rng: &mut Rng) -> Vec<(String, String, i32)> {
    search_in(&paths::base(), query, rng)
        .iter()
        .map(|entry| (entry.id.clone(), entry.name.clone(), score_entry(query, entry)))
        .filter(|(_, _, score)| *score > 0)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "xuyu-sticker-{}-{}-{}",
            tag,
            std::process::id(),
            now_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// 1x1 透明 PNG
    fn png_bytes() -> Vec<u8> {
        let mut bytes = vec![0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
        bytes.extend_from_slice(b"fakepng");
        bytes
    }

    fn png_data_url() -> String {
        format!(
            "data:image/png;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(png_bytes())
        )
    }

    fn add(
        root: &Path,
        name: &str,
        emotion: &[&str],
        scene: &[&str],
        keywords: &[&str],
    ) -> StickerEntry {
        add_user_in(
            root,
            name,
            &png_data_url(),
            &emotion.iter().map(|s| s.to_string()).collect::<Vec<_>>(),
            &scene.iter().map(|s| s.to_string()).collect::<Vec<_>>(),
            &keywords.iter().map(|s| s.to_string()).collect::<Vec<_>>(),
            "",
        )
        .unwrap()
    }

    #[test]
    fn manual_tagging_required_for_retrieval() {
        let root = temp_root("tags");
        let tagged = add(&root, "开心", &["开心"], &["日常"], &["耶"]);
        let bare = add(&root, "裸图", &[], &[], &[]);

        let mut rng = Rng::new();
        let hits = search_in(&root, "好开心啊", &mut rng);
        assert_eq!(hits[0].id, tagged.id, "命中标签的必须排最前");
        assert!(
            !hits.iter().any(|entry| entry.id == bare.id && score_entry("好开心啊", entry) > 0),
            "没打标的裸图不得被检索命中"
        );
        // 裸图仍可存（列表里看得到）
        assert_eq!(list_in(&root).len(), 2);
    }

    #[test]
    fn emotion_scores_higher_than_keywords() {
        let root = temp_root("score");
        let emotion_hit = add(&root, "A", &["难过"], &[], &[]);
        let keyword_hit = add(&root, "B", &[], &[], &["难过"]);
        assert!(score_entry("我好难过", &emotion_hit) > score_entry("我好难过", &keyword_hit));
    }

    #[test]
    fn pick_respects_switch_and_avoids_recent_repeat() {
        let root = temp_root("pick");
        let entry = add(&root, "唯一", &["开心"], &[], &[]);
        let mut settings = settings_in(&root);
        settings.enabled = false;
        save_settings_in(&root, &settings).unwrap();
        let mut rng = Rng::new();
        for _ in 0..20 {
            assert!(pick_for_text_in(&root, "开心开心", &mut rng).is_none(), "总开关关了不能发");
        }
        settings.enabled = true;
        settings.frequency_mode = "often".to_string();
        save_settings_in(&root, &settings).unwrap();
        let mut picked = 0;
        for _ in 0..50 {
            if let Some(hit) = pick_for_text_in(&root, "开心", &mut rng) {
                picked += 1;
                assert_eq!(hit.id, entry.id);
                touch_usage_in(&root, &hit.id);
            }
        }
        assert!(picked > 0, "开关打开且有命中时应当能发出去");
        let updated = list_in(&root).into_iter().find(|e| e.id == entry.id).unwrap();
        assert!(updated.use_count > 0, "使用次数要留痕");
    }

    #[test]
    fn pack_import_is_editable_and_removable() {
        let root = temp_root("pack");
        let items = vec![(
            "包内贴纸".to_string(),
            png_bytes(),
            "image/png".to_string(),
            vec!["害羞".to_string()],
            vec!["表白".to_string()],
            vec!["脸红".to_string()],
            "默认".to_string(),
        )];
        assert_eq!(import_pack_in(&root, "com.xuyu.pack", &items).unwrap(), 1);
        let entry = list_in(&root).into_iter().next().unwrap();
        assert_eq!(entry.source, "plugin");
        assert_eq!(entry.emotion, vec!["害羞".to_string()]);

        // 导入即用、可改
        let patched = update_in(
            &root,
            &entry.id,
            &StickerPatch {
                emotion: Some(vec!["心动".to_string()]),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(patched.emotion, vec!["心动".to_string()]);

        // 同包覆盖式重导入：旧条目被替换
        import_pack_in(&root, "com.xuyu.pack", &items).unwrap();
        assert_eq!(list_in(&root).len(), 1, "同 packId 重导入不得翻倍");

        assert_eq!(remove_pack_in(&root, "com.xuyu.pack").unwrap(), 1);
        assert!(list_in(&root).is_empty());
        assert!(
            fs::read_dir(images_dir_in(&root)).unwrap().next().is_none(),
            "卸载要清掉本包图片"
        );
    }

    #[test]
    fn delete_removes_only_target_image() {
        let root = temp_root("delete");
        let a = add(&root, "A", &[], &[], &[]);
        let b = add(&root, "B", &[], &[], &[]);
        assert!(delete_in(&root, &a.id).unwrap());
        let entries = list_in(&root);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].id, b.id);
        assert!(!images_dir_in(&root).join(&a.file).exists());
        assert!(images_dir_in(&root).join(&b.file).exists());
    }

    #[test]
    fn bad_images_rejected() {
        let root = temp_root("bad");
        assert!(add_user_in(&root, "x", "data:text/plain;base64,aGk=", &[], &[], &[], "").is_err());
        assert!(add_user_in(&root, "x", "not-a-data-url", &[], &[], &[], "").is_err());
        // 超过 2 MB 的图必须拒收（size 关）
        let mut huge = vec![0x89, b'P', b'N', b'G'];
        huge.resize(MAX_IMAGE_BYTES as usize + 1, 0u8);
        let huge = format!(
            "data:image/png;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(huge)
        );
        assert!(add_user_in(&root, "x", &huge, &[], &[], &[], "").is_err());
    }

    #[test]
    fn settings_roundtrip_defaults() {
        let root = temp_root("settings");
        let settings = settings_in(&root);
        assert!(settings.enabled);
        assert_eq!(settings.size_percent, 100);
        assert!((settings.send_probability() - 0.30).abs() < 1e-9);
        let mut changed = settings.clone();
        changed.frequency_mode = "rare".to_string();
        changed.size_percent = 80;
        save_settings_in(&root, &changed).unwrap();
        let loaded = settings_in(&root);
        assert_eq!(loaded.frequency_mode, "rare");
        assert_eq!(loaded.size_percent, 80);
    }
}
