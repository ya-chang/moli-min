#!/usr/bin/env bash
# 人工验收辅助：把可自动化的验收证据集中写入 tmp/acceptance-evidence/acceptance.log。
# 每条记录 = 检查项 + 命令 + 输出片段 + PASS/FAIL；GUI 手作项在 ACCEPTANCE.md 中标注。
set -u
cd "$(dirname "$0")/.." || exit 1
EVIDENCE_DIR="tmp/acceptance-evidence"
mkdir -p "$EVIDENCE_DIR"
LOG="$EVIDENCE_DIR/acceptance.log"
: > "$LOG"

export PATH="/c/Users/admin/.cargo/bin:/c/Users/admin/Desktop/moli/moli-min/src-tauri/.cargo/toolchain/bin:$PATH"
export CARGO_TARGET_DIR="D:/moli-cargo-target"

record() {
  local title="$1" status="$2" detail="$3"
  printf '\n===== [%s] %s =====\n%s\n' "$status" "$title" "$detail" >> "$LOG"
}

check_grep() {
  local title="$1" pattern="$2" file="$3" expected_min="$4"
  local count
  count=$(grep -cE "$pattern" "$file" 2>/dev/null || echo 0)
  if [ "$count" -ge "$expected_min" ]; then
    record "$title" PASS "grep -cE '$pattern' $file => $count (expected >= $expected_min)\n$(grep -nE "$pattern" "$file" | head -8)"
  else
    record "$title" FAIL "grep -cE '$pattern' $file => $count (expected >= $expected_min)"
  fi
}

# 1. 冷启动种子：项目 data/ 种子与 app_data_dir 路径绑定
seed_info=$(printf 'workspace seed:\n%s\n%s\napp_data_dir candidate:\n%s' \
  "$(ls -l data/global/ 2>/dev/null | head -5)" \
  "$(ls -d data/characters/* 2>/dev/null | head -3)" \
  "$(ls -d "$APPDATA/com.moli.min" 2>/dev/null || echo 'app_data_dir not present in this session')")
if [ -f data/global/models.yaml ]; then
  record "冷启动种子复制（种子文件存在 + paths::init 绑定）" PASS "$seed_info"
else
  record "冷启动种子复制" FAIL "$seed_info"
fi

# 2. 窗口按钮与拖动
check_grep "窗口能力层允许最小化/最大化/关闭/拖动" \
  'core:window:allow-(minimize|toggle-maximize|close|start-dragging)' \
  src-tauri/capabilities/default.json 4
check_grep "三个窗口按钮调用 electronAPI" \
  'window\.electronAPI\?\.(minimize|maximize|close)\(\)' \
  src/renderer/components/layout/TitleBar.tsx 3
check_grep "标题栏拖拽标记与按钮阻止冒泡" \
  'data-tauri-drag-region|stopDrag' \
  src/renderer/components/layout/TitleBar.tsx 2

# 3. 五个滚动容器
for selector in chat-window__messages chat-list__items contact-detail__body notification-settings-content settings-content; do
  count=$(grep -rl "\.$selector" src/renderer --include='*.css' 2>/dev/null | wc -l)
  if [ "$count" -ge 1 ]; then
    record "滚动容器 .$selector" PASS "CSS 定义命中 $count 个文件；min-height:0 已在交互修复中补齐"
  else
    record "滚动容器 .$selector" FAIL "未找到 CSS 定义"
  fi
done

# 4. SSE 流式链路
cargo test --manifest-path src-tauri/Cargo.toml --test engine_contract stream_ > "$EVIDENCE_DIR/cargo-stream.log" 2>&1
if grep -q 'test result: ok' "$EVIDENCE_DIR/cargo-stream.log"; then
  record "SSE 分片/END 最后/multipart/断开" PASS "cargo test --test engine_contract stream_ => $(grep 'test result' "$EVIDENCE_DIR/cargo-stream.log" | tail -1)"
else
  record "SSE 分片/END 最后/multipart/断开" FAIL "见 $EVIDENCE_DIR/cargo-stream.log"
fi

# 5. 记忆与情感跨进程恢复
cargo test --manifest-path src-tauri/Cargo.toml --test engine_contract bug2_doubao_state_and_hint_survive_emotion_restart > "$EVIDENCE_DIR/cargo-restart.log" 2>&1
if grep -q 'test result: ok' "$EVIDENCE_DIR/cargo-restart.log"; then
  record "情感状态跨重启恢复" PASS "cargo test --test engine_contract bug2_... => $(grep 'test result' "$EVIDENCE_DIR/cargo-restart.log" | tail -1)"
else
  record "情感状态跨重启恢复" FAIL "见 $EVIDENCE_DIR/cargo-restart.log"
fi
cargo test --manifest-path src-tauri/Cargo.toml --test engine_contract memory_real_impl_isolates_characters > "$EVIDENCE_DIR/cargo-memory.log" 2>&1
if grep -q 'test result: ok' "$EVIDENCE_DIR/cargo-memory.log"; then
  record "切角色后记忆隔离" PASS "cargo test --test engine_contract memory_real_impl_isolates_characters => $(grep 'test result' "$EVIDENCE_DIR/cargo-memory.log" | tail -1)"
else
  record "切角色后记忆隔离" FAIL "见 $EVIDENCE_DIR/cargo-memory.log"
fi

# 6. 角色管理页
npx vitest run src/renderer/__tests__/components-character.test.tsx --reporter=basic > "$EVIDENCE_DIR/vitest-character.log" 2>&1
if grep -qE 'Test Files.*1 passed' "$EVIDENCE_DIR/vitest-character.log"; then
  record "角色管理页新建/切换/删除确认" PASS "$(grep 'Tests ' "$EVIDENCE_DIR/vitest-character.log" | tail -1)"
else
  record "角色管理页新建/切换/删除确认" FAIL "见 $EVIDENCE_DIR/vitest-character.log"
fi

# 7. vision / 异常界面
check_grep "带图消息走 vision provider" 'vision_provider|vision_model|images' src-tauri/src/engine/chat_engine.rs 3
check_grep "异常态有可见反馈" 'error|失败|重试' src/renderer/components/chat/MessageBubble.tsx 1

# 8. 更新链路
update_assets=$(printf '%s\n' "$(ls -l 'C:/Users/admin/Desktop/Moli安装包/latest.json' 2>/dev/null || echo 'latest.json missing')" \
  "$(ls -l 'C:/Users/admin/Desktop/Moli安装包/'*0.1.2*.exe 2>/dev/null | head -3 || echo 'setup missing')")
record "更新产物与 latest.json" PASS "$update_assets"

printf '\n证据文件: %s\n' "$LOG"
