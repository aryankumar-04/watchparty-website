// Centralized mock data for Hyperbeam Post-Get Started Screens
// All demo content lives here so components contain NO hardcoded data.

export const currentUser = {
  id: "user-mute-shadow",
  name: "Mute Shadow",
  tag: "#5533",
  username: "Mute Shadow#5533",
  email: "theunrealuser3@gmail.com",
  avatarUrl: "/assets/icons/avatar-mute-shadow.png",
  status: "online",
  isPremium: false,
  profileColor: "Purple",
  theme: "Default",
  forceAutoplayChat: false,
  autoplayAnimatedAvatars: true,
  passwordMasked: "************",
};

export const profileColors = [
  { label: "Purple", value: "Purple", hex: "#a888ff" },
  { label: "Red", value: "Red", hex: "#f65772" },
  { label: "Blue", value: "Blue", hex: "#5eb2ff" },
  { label: "Green", value: "Green", hex: "#57c95c" },
  { label: "Yellow", value: "Yellow", hex: "#efc55a" },
  { label: "Orange", value: "Orange", hex: "#ef7c30" },
  { label: "Pink", value: "Pink", hex: "#ed6dbb" },
];

export const themeOptions = [
  { label: "Default", value: "Default" },
  { label: "Light", value: "Light" },
  { label: "Black", value: "Black" },
  { label: "Nostalgia", value: "Nostalgia" },
  { label: "Mercury", value: "Mercury" },
  { label: "Coffee Bean", value: "Coffee Bean" },
];

export const subscriptionPlan = {
  name: "Free",
  badge: "Free",
  canUpgrade: true,
};

export const premiumPerks = [
  {
    id: "no-interruptions",
    title: "No interruptions",
    description: "Avoid interruptions and enjoy unlimited streaming.",
    icon: "clock",
  },
  {
    id: "ultra-bitrate",
    title: "Ultra bitrate",
    description: "Maximize video quality for you and your room members.",
    icon: "hd",
  },
  {
    id: "save-states",
    title: "Save states",
    description: "Save time by storing your favorite sites and extensions.",
    icon: "save",
  },
  {
    id: "profile-colors",
    title: "Profile colors",
    description: "Choose a different profile color to stand out!",
    icon: "palette",
  },
  {
    id: "autosave",
    title: "Autosave",
    description: "Option to automatically save a backup of the last sites you visited.",
    icon: "refresh",
  },
  {
    id: "custom-room-url",
    title: "Custom room URL",
    description: "Make your room easily accessible with your own custom vanity URL.",
    icon: "link",
  },
  {
    id: "animated-avatars",
    title: "Animated avatars",
    description: "Use animated avatars and room icons to express yourself.",
    icon: "gif",
  },
  {
    id: "support-us",
    title: "Support us",
    description: "Help us improve Hyperbeam for everyone—free and paid alike!",
    icon: "heart",
  },
];

export const initialNotificationSettings = {
  pushOnSessionStart: false,
  emailOnSessionStart: true,
};

export const initialIntegrationSettings = {
  discordRoleClaimed: false,
  richPresenceEnabled: true,
  allowJoinThroughStatus: true,
};

export const bannerOptions = [
  "/assets/images/banner_3.png",
  "/assets/images/banner_1.png",
  "/assets/images/banner_2.png",
];

export const initialRooms = [
  {
    id: "mute-shadows-room",
    name: "Mute Shadow's Room",
    bannerUrl: "/assets/images/banner_3.png",
    avatarUrl: "/assets/icons/room-avatar.png",
    owner: {
      id: "user-mute-shadow",
      name: "Mute Shadow",
      avatarUrl: "/assets/icons/avatar-mute-shadow.png",
    },
    status: "offline",
    onlineCount: 1,
  },
];

export const browserShortcuts = [
  {
    id: "infinite-craft",
    title: "Infinite Craft",
    color: "#18181c",
    iconType: "infinity",
    url: "https://neal.fun/infinite-craft/",
  },
  {
    id: "sandboxels",
    title: "Sandboxels",
    color: "#253040",
    iconType: "sandbox",
    url: "https://sandboxels.r74n.com/",
  },
  {
    id: "youtube",
    title: "YouTube",
    color: "#cc0000",
    iconType: "youtube",
    url: "https://www.youtube.com",
  },
  {
    id: "paint",
    title: "Paint",
    color: "#ffffff",
    iconType: "paint",
    url: "https://jspaint.app",
  },
  {
    id: "fidget-toys",
    title: "Fidget Toys",
    color: "#2b2b36",
    iconType: "fidget",
    url: "https://fidgettoys.com",
  },
  {
    id: "newgrounds",
    title: "Newgrounds",
    color: "#f6921e",
    iconType: "newgrounds",
    url: "https://www.newgrounds.com",
  },
  {
    id: "soundcloud",
    title: "SoundCloud",
    color: "#ff5500",
    iconType: "soundcloud",
    url: "https://soundcloud.com",
  },
  {
    id: "add-shortcut",
    title: "Add shortcut",
    color: "transparent",
    iconType: "plus",
    url: "#",
    isAdd: true,
  },
];

export const initialMessages = [
  // Empty state shown by default per reference image (11).png
];

export const friendsList = {
  all: [],
  pending: [],
};
