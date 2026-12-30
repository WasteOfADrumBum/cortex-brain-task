// Cortex settings. This is the only file you should need to edit.
window.CORTEX_CONFIG = {
  // Google OAuth "Web application" client ID (ends in .apps.googleusercontent.com).
  // Its Authorized redirect URIs must list the site URL with a trailing slash, e.g. https://cortex.onesmall.company/
  googleClientId: "1026246530998-ohni0qethq13jor9hreup0v81hlmkptr.apps.googleusercontent.com",

  // The ids of your own Drive files (the Second Brain folder, the budget sheet, the Rules index and About me docs)
  // are not kept here, because this file is public. They are Vercel variables (CORTEX_BRAIN_FOLDER_ID,
  // CORTEX_FINANCE_SHEET_ID, CORTEX_RULES_DOC_ID, CORTEX_ABOUT_DOC_ID) that /api/files gives only to a signed-in
  // browser. Finances reads the budget sheet straight from Drive in this browser (read-only), so the numbers never
  // pass through the Cortex server; links to a tab use the Sheets API's tab ids.

  // Default weather location. You can change it on the dashboard; that choice is saved in this browser.
  weather: {
    name: "Trinity, NC 27370",
    lat: 35.8929,
    lon: -79.9917,
    units: "fahrenheit", // "fahrenheit" or "celsius"
  },

  clock24h: false,

  // Name in the Home greeting ("Good morning, Joshua").
  userName: "Joshua",

  // Home's Now playing panel embeds this Spotify playlist (any open.spotify.com playlist, album or track link).
  // Leave it empty to show a short "add a playlist" note instead.
  spotifyPlaylistUrl: "https://open.spotify.com/playlist/2E6Qyjz9QtsOr0uteaizsl",

  // Quick links on Home. Add, remove or reorder freely. A link with `file` instead of `url` points at one of your
  // private Drive files (see above) and appears once you are signed in.
  launchers: [
    { label: "Second Brain", code: "SB", file: "brainFolder", kind: "folder" },
    { label: "Rules index", code: "00", file: "rulesDoc" },
    { label: "About me", code: "AM", file: "aboutDoc" },
    { label: "Gmail", code: "GM", url: "https://mail.google.com/" },
    { label: "Calendar", code: "CA", url: "https://calendar.google.com/" },
    { label: "Todoist", code: "TD", url: "https://app.todoist.com/" },
    { label: "Claude", code: "CL", url: "https://claude.ai/" },
    { label: "ChatGPT", code: "GP", url: "https://chatgpt.com/" },
    { label: "Gemini", code: "GE", url: "https://gemini.google.com/" },
  ],

  // Recurring brain routines. Home's Second Brain panel uses the Claude sweep and the Muse check. day: 0 = Sunday ... 6 = Saturday. time: 24h local time.
  schedule: [
    { label: "Weekly brain sweep", who: "Claude", day: 1, time: "07:47" },
    { label: "Sweep task due", who: "Todoist", day: 1, time: "09:00" },
    { label: "Sweep health check", who: "Muse", day: 6, time: "13:00" },
  ],

  // How Cortex recognises special notes by file name (case-insensitive).
  patterns: {
    index: "^00-index",
    profile: "about-me",
    digest: "digest",
    retired: "-retired",
  },

  // A sweep counts as "ran this week" for this many days after the newest digest note.
  sweepIntervalDays: 7,

  // Ops checklist: Todoist tasks (labeled @system) that each automation completes when it runs.
  // The checklist shows the newest completion in the last 7 days, or a warning when there is none.
  healthChecks: [
    { name: "Brain sweep", task: "Brain sweep ran" },
    { name: "Muse check", task: "Muse check ran" },
  ],

  // Ops checklist: the brain inbox is healthy while fewer than this many notes are waiting.
  inboxLimit: 7,
};
