export default {
  nav: { search: "Search", library: "Library", settings: "Settings" },
  actions: {
    upload: "Upload",
    signOut: "Sign Out",
    save: "Save",
    cancel: "Cancel",
    delete: "Delete",
    confirm: "Confirm",
    retry: "Retry",
    clear: "Clear",
  },
  search: {
    placeholder: "Search pages, slides, transcripts…",
    hero: "Knowledge Base",
    noResults: "No results. Try different keywords or adjust the filters.",
    noMatch: "No matching results — adjust the kind or group filters.",
    result: "result",
    results: "results",
    groups: "Groups",
    clear: "clear",
    aiAssistant: "AI Assistant",
  },
  detail: {
    preview: "Preview",
    download: "Download",
    original: "Original",
    loading: "Loading…",
    noTranslation: "(no translation yet)",
    units: "Content Units",
  },
  brand: { title: "Mentro", subtitle: "Knowledge Base" },
  theme: {
    toggle: "Toggle theme",
    light: "Light",
    dark: "Dark",
    system: "System",
  },
  lang: { toggle: "Switch language", label: "Language" },
  role: { superAdmin: "Super admin", admin: "Admin", user: "User" },
  userMenu: {
    open: "Account menu",
    preferences: "Preferences",
    security: "Account security",
    signOut: "Sign out",
  },
  preferences: {
    saved: "Preference saved",
    saveFailed: "Couldn't save this to your account — kept for this browser",
    language: "Language",
    languageDesc: "The language of menus and pages.",
    theme: "Theme",
    themeDesc: "System follows this device's appearance setting.",
    model: "AI model",
    modelDesc: "Used for the AI overview on the search page.",
    modelDefault: "Site default ({name})",
  },
  security: {
    password: "Password",
    passwordDesc: "Changing it signs every other device out.",
    currentPassword: "Current password",
    newPassword: "New password",
    confirmPassword: "Confirm new password",
    updatePassword: "Update password",
    passwordUpdated: "Password updated — other devices were signed out",
    passwordMismatch: "The new passwords do not match",
    email: "Email",
    emailDesc: "A code sent to the new address confirms each change.",
    currentEmail: "Current email",
    noEmail: "No email set",
    verified: "verified",
    unverified: "not verified",
    newEmail: "New email address",
    sendCode: "Send code",
    code: "6-digit code",
    confirmEmail: "Confirm email",
    codeSent: "A 6-digit code was sent to {email}",
    useOtherAddress: "Use a different address",
    emailUpdated: "Email updated",
    mailOff:
      "Changing your email is unavailable until the administrator configures mail.",
    devices: "Devices",
    devicesDesc:
      "Every other browser and phone will have to sign in again. This one stays signed in.",
    signOutOthers: "Sign out of all other devices",
    signOutOthersTitle: "Sign out everywhere else?",
    signOutOthersBody:
      "Every other device will have to sign in again to access Mentro.",
    signedOutOthers:
      "Signed out {n} other device | Signed out {n} other devices",
    onlyDevice: "You are only signed in on this device",
  },
  settings: {
    title: "Settings",
    search: "Search settings",
    clearSearch: "Clear search",
    allSections: "{total} sections",
    results: "{found} of {total} sections",
    noResults: "No settings match your search",
    noResultsHint: "Try a different word, or clear the search.",
    group: { account: "Account", admin: "Administration" },
    copyLink: "Copy link to this section",
    linkCopied: "Link copied",
    linkFailed: "Couldn't copy the link",
    unsavedIn: "Unsaved changes in {sections}",
    sections: {
      preferences: {
        title: "Preferences",
        description:
          "Language, appearance and the AI model used for your answers.",
        keywords:
          "language theme dark light appearance system interface model ai 语言 主题 深色 浅色 外观 界面 模型 偏好",
      },
      "account-security": {
        title: "Account security",
        description:
          "Your password, your email, and the devices you are signed in on.",
        keywords:
          "password email mail sign out devices sessions security 密码 邮箱 邮件 退出 登录 设备 安全",
      },
      "user-groups": {
        title: "User groups",
        description: "Groups of users that permissions can be granted to.",
        keywords:
          "groups members permissions acl subjects 用户组 成员 权限 分组",
      },
      users: {
        title: "Users",
        description: "Accounts, their roles, and pending registrations.",
        keywords:
          "accounts roles approve reject enable disable reset password registration approval 用户 账号 角色 审批 启用 重置密码",
      },
      registration: {
        title: "Registration",
        description: "Who may register, approval, and email verification.",
        keywords:
          "sign up allow approval policy mail email verification 注册 审批 邮件 邮箱 验证",
      },
      email: {
        title: "Email",
        description:
          "How Mentro sends mail: an SMTP server or a webhook relay.",
        keywords:
          "outgoing mail smtp tls ssl starttls port server webhook relay bearer sender display message-id 发信 邮件 中继 端口 证书 发件人",
      },
      translation: {
        title: "Translation",
        description: "Target languages, translation backends and progress.",
        keywords:
          "languages backends deepl baidu google libretranslate glossary rate llm 翻译 语言 后端 术语 速率",
      },
      models: {
        title: "AI models",
        description:
          "AI models available to the assistant, and the site default.",
        keywords:
          "llm endpoints api key base url default openai model 模型 接口 密钥 默认",
      },
    },
  },
  library: {
    rescan: "Rescan library",
    rescanStarted: "Rescan started — the list refreshes in a few seconds",
  },
  toast: { sessionExpired: "Session expired — sign in again" },
};
