pub mod commands;
pub mod engine;
pub mod plugin;
pub mod store;
pub mod tts;

use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            // 统一数据根目录：tauri::Manager::app_data_dir()
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::current_dir().unwrap_or_default());
            store::paths::init(&data_dir);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // 阶段 1：ping
            commands::chat::ping,
            // 阶段 2：18 个白名单通道
            commands::chat::chat_send,
            commands::chat::chat_history,
            commands::chat::chat_export,
            commands::character::character_list,
            commands::character::character_active,
            commands::character::character_create,
            commands::character::character_switch,
            commands::character::character_update,
            commands::character::character_delete,
            // 1.4.0：角色分享包（.xuyu-share）
            commands::character::character_share_export,
            commands::character::character_share_import,
            commands::settings::settings_get,
            commands::settings::settings_update,
            commands::settings::user_load_profile,
            commands::settings::user_save_profile,
            commands::avatar::avatar_load,
            commands::avatar::avatar_save,
            commands::settings::kv_get,
            commands::settings::kv_set,
            // 阶段 3：5 个硬编码通道
            commands::extra::emoji_get_config,
            commands::extra::emoji_update_config,
            commands::extra::notification_settings_updated,
            commands::extra::notification_clicked,
            commands::extra::notification_hidden,
            commands::extra::test_notification,
            // 1.1.0：插件系统 / 主题 / 气泡 / 服务商外置
            commands::plugin::plugin_list,
            commands::plugin::plugin_theme,
            commands::plugin::theme_select,
            commands::plugin::plugin_install_data,
            commands::plugin::plugin_install_url,
            commands::plugin::plugin_install_dialog,
            commands::plugin::plugin_uninstall,
            commands::plugin::plugin_set_enabled,
            commands::plugin::plugin_create_local,
            commands::plugin::plugin_update_local,
            commands::plugin::plugin_fork,
            commands::plugin::plugin_export,
            commands::plugin::plugin_registry,
            commands::plugin::bubble_save,
            commands::plugin::bubble_clear,
            commands::plugin::bubble_info,
            commands::plugin::provider_update,
            commands::plugin::provider_overrides,
            commands::plugin::provider_models,
            commands::plugin::provider_probe,
            // 1.5.0：表情图库引擎
            commands::sticker::sticker_list,
            commands::sticker::sticker_add,
            commands::sticker::sticker_update,
            commands::sticker::sticker_delete,
            commands::sticker::sticker_search,
            commands::sticker::sticker_settings,
            commands::sticker::sticker_touch,
            // 1.5.1：红包/转账虚拟账本
            commands::redpacket::redpacket_ledger,
            commands::redpacket::redpacket_record,
            commands::redpacket::redpacket_adjust,
            // 1.6.0：朋友圈（一期，手动发动态）
            commands::moments::moments_list,
            commands::moments::moments_publish,
            commands::moments::moments_delete,
            // 2.0.0：TTS 语音线（SAPI 默认 + 云端可选）
            commands::tts::tts_voices,
            commands::tts::tts_speak,
            commands::tts::tts_stop
        ])
        .run(tauri::generate_context!())
        .expect("絮语 Xuyu 应用启动失败");
}
