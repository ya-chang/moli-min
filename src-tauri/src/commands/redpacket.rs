// 红包/转账账本命令（1.5.1）：查询零钱流水 / 记一笔收支 / 手动调整。
// 「仅供娱乐」——本地虚拟余额，与真实支付无关。账本逻辑全在 ledger_store。

use serde_json::Value;

use crate::store::ledger_store;

/// 零钱余额 + 收支流水（最新在最后）
#[tauri::command]
pub async fn redpacket_ledger() -> Result<Value, String> {
    let state = tokio::task::spawn_blocking(ledger_store::state)
        .await
        .map_err(|error| error.to_string())?;
    Ok(serde_json::to_value(&state).map_err(|error| error.to_string())?)
}

/// 记一笔收支：direction=income|expense，kind=red_packet|lucky|transfer，金额单位分。
/// 用户发红包/转账=expense（发送时刻）；拆 AI 红包/收 AI 转账=income（拆开/收款时刻）。
#[tauri::command]
pub async fn redpacket_record(params: Value) -> Result<Value, String> {
    let direction = params
        .get("direction")
        .and_then(Value::as_str)
        .ok_or_else(|| "缺少参数 direction".to_string())?
        .to_string();
    let kind = params.get("kind").and_then(Value::as_str).unwrap_or("red_packet").to_string();
    let amount_cents = params
        .get("amountCents")
        .and_then(Value::as_i64)
        .ok_or_else(|| "缺少参数 amountCents".to_string())?;
    let note = params.get("note").and_then(Value::as_str).unwrap_or("").to_string();
    let state = tokio::task::spawn_blocking(move || {
        ledger_store::record(&direction, &kind, amount_cents, &note)
    })
    .await
    .map_err(|error| error.to_string())??;
    Ok(serde_json::to_value(&state).map_err(|error| error.to_string())?)
}

/// 手动调整余额（可正可负），标注「仅供娱乐」的入口。
#[tauri::command]
pub async fn redpacket_adjust(params: Value) -> Result<Value, String> {
    let delta_cents = params
        .get("deltaCents")
        .and_then(Value::as_i64)
        .ok_or_else(|| "缺少参数 deltaCents".to_string())?;
    let note = params.get("note").and_then(Value::as_str).unwrap_or("手动调整").to_string();
    let state = tokio::task::spawn_blocking(move || ledger_store::adjust(delta_cents, &note))
        .await
        .map_err(|error| error.to_string())??;
    Ok(serde_json::to_value(&state).map_err(|error| error.to_string())?)
}
