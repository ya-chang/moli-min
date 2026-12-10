// 本地虚拟余额账本（1.5.1 红包/转账）：零钱余额 + 收支流水。
// 「仅供娱乐」——纯本地虚拟数字，与真实支付无关。
//
// 规则：
// 1. 用户主动发出红包/转账 = 支出，发送时刻记账。
// 2. AI 主动发的红包 = 拆开时刻收入；AI 的转账 = 收款时刻收入（退还则不记账）。
// 3. 手动调整 = 一条 adjust 流水，可正可负。
// 4. 流水只增不改，方便回看；上限 500 条滚动裁剪。

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

use crate::store::json_store;

pub const MAX_ENTRIES: usize = 500;
/// 初始零钱（分）：¥520.00，图个彩头
pub const INITIAL_BALANCE_CENTS: i64 = 520_00;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LedgerEntry {
    pub id: String,
    /// income | expense | adjust
    pub direction: String,
    /// red_packet | lucky | transfer | manual
    pub kind: String,
    /// 金额（分）；adjust 时可为负
    pub amount_cents: i64,
    pub note: String,
    pub created_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LedgerState {
    pub balance_cents: i64,
    pub entries: Vec<LedgerEntry>,
}

impl Default for LedgerState {
    fn default() -> Self {
        Self {
            balance_cents: INITIAL_BALANCE_CENTS,
            entries: Vec::new(),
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

fn path_in(root: &Path) -> PathBuf {
    root.join("ledger.json")
}

pub fn state_in(root: &Path) -> LedgerState {
    let state: LedgerState = json_store::read(&path_in(root));
    if state.balance_cents == 0 && state.entries.is_empty() {
        // 首次打开：给初始零钱，不记流水（备注里写明仅供娱乐）
        return LedgerState::default();
    }
    state
}

fn save_in(root: &Path, state: &LedgerState) -> Result<(), String> {
    if let Some(parent) = path_in(root).parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    json_store::write(&path_in(root), state).map_err(|error| error.to_string())
}

/// 记一笔流水（收入/支出）并更新余额。amount_cents 必须为正。
pub fn record_in(
    root: &Path,
    direction: &str,
    kind: &str,
    amount_cents: i64,
    note: &str,
) -> Result<LedgerState, String> {
    if direction != "income" && direction != "expense" {
        return Err("方向只能是 income / expense".to_string());
    }
    if amount_cents <= 0 {
        return Err("金额必须大于 0".to_string());
    }
    let mut state = state_in(root);
    let delta = if direction == "income" { amount_cents } else { -amount_cents };
    state.balance_cents += delta;
    push_entry(&mut state, direction, kind, delta, note);
    save_in(root, &state)?;
    Ok(state)
}

/// 手动调整余额（可正可负），记一条 adjust 流水
pub fn adjust_in(root: &Path, delta_cents: i64, note: &str) -> Result<LedgerState, String> {
    if delta_cents == 0 {
        return Err("调整金额不能为 0".to_string());
    }
    let mut state = state_in(root);
    state.balance_cents += delta_cents;
    push_entry(&mut state, "adjust", "manual", delta_cents, note);
    save_in(root, &state)?;
    Ok(state)
}

fn push_entry(state: &mut LedgerState, direction: &str, kind: &str, delta: i64, note: &str) {
    state.entries.push(LedgerEntry {
        id: format!("led_{}_{}", now_secs(), now_nanos() % 1_000_000),
        direction: direction.to_string(),
        kind: kind.to_string(),
        amount_cents: delta,
        note: note.trim().to_string(),
        created_at: now_secs(),
    });
    // 流水只增不改，但限长滚动裁剪（删最旧）
    if state.entries.len() > MAX_ENTRIES {
        let overflow = state.entries.len() - MAX_ENTRIES;
        state.entries.drain(0..overflow);
    }
}

// ---------- 非 _in 包装（生产路径） ----------

pub fn state() -> LedgerState {
    state_in(&paths_base())
}

pub fn record(direction: &str, kind: &str, amount_cents: i64, note: &str) -> Result<LedgerState, String> {
    record_in(&paths_base(), direction, kind, amount_cents, note)
}

pub fn adjust(delta_cents: i64, note: &str) -> Result<LedgerState, String> {
    adjust_in(&paths_base(), delta_cents, note)
}

fn paths_base() -> PathBuf {
    crate::store::paths::base()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "xuyu-ledger-{}-{}-{}",
            tag,
            std::process::id(),
            now_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn first_open_starts_with_initial_balance() {
        let root = temp_root("init");
        let state = state_in(&root);
        assert_eq!(state.balance_cents, INITIAL_BALANCE_CENTS);
        assert!(state.entries.is_empty());
    }

    #[test]
    fn record_moves_balance_and_keeps_trail() {
        let root = temp_root("record");
        let state = record_in(&root, "expense", "red_packet", 2000, "发出红包").unwrap();
        assert_eq!(state.balance_cents, INITIAL_BALANCE_CENTS - 2000);
        let state = record_in(&root, "income", "transfer", 1000, "收到转账").unwrap();
        assert_eq!(state.balance_cents, INITIAL_BALANCE_CENTS - 2000 + 1000);
        assert_eq!(state.entries.len(), 2);
        // 最新在最后，金额带方向符号，回看时收支一目了然
        assert_eq!(state.entries[1].amount_cents, 1000);
        assert_eq!(state.entries[0].amount_cents, -2000);
    }

    #[test]
    fn adjust_is_manual_and_accepts_negative() {
        let root = temp_root("adjust");
        let state = adjust_in(&root, -5000, "手动扣减").unwrap();
        assert_eq!(state.balance_cents, INITIAL_BALANCE_CENTS - 5000);
        assert_eq!(state.entries[0].direction, "adjust");
        assert!(adjust_in(&root, 0, "零").is_err(), "0 元调整应拒绝");
    }

    #[test]
    fn rejects_bad_input_and_trims_overflow() {
        let root = temp_root("guard");
        assert!(record_in(&root, "thief", "x", 100, "方向错").is_err());
        assert!(record_in(&root, "income", "x", -1, "负金额").is_err());
        assert!(record_in(&root, "income", "x", 0, "零金额").is_err());
        for index in 0..(MAX_ENTRIES + 10) {
            record_in(&root, "income", "red_packet", 1, &format!("第{}笔", index)).unwrap();
        }
        let state = state_in(&root);
        assert_eq!(state.entries.len(), MAX_ENTRIES, "流水限长滚动裁剪");
    }
}
