/**
 * Application-wide constants for StreamChat Extension
 */

// Reddit API Configuration (kept for reference/fallback)
export const REDDIT_CONFIG = {
    BASE_URL: 'https://www.reddit.com',
    SEARCH_ENDPOINT: '/search.json',
    USER_AGENT: 'NetflixRedditExtension/1.0.0',

    // Rate limiting
    MAX_REQUESTS_PER_MINUTE: 10,
    RATE_LIMIT_WINDOW_MS: 60000,

    // Cache settings
    CACHE_TTL_MS: 24 * 60 * 60 * 1000, // 24 hours

    // Search settings
    DEFAULT_RESULT_LIMIT: 10,
    SORT_OPTIONS: {
        RELEVANCE: 'relevance',
        NEW: 'new',
        TOP: 'top',
        COMMENTS: 'comments'
    }
};

// Google Custom Search API Configuration
export const GOOGLE_CSE_CONFIG = {
    API_ENDPOINT: 'https://www.googleapis.com/customsearch/v1',
    // API key and CX stored in chrome.storage.local for security
    MAX_RESULTS_PER_QUERY: 10,  // Google CSE limit per request
    CACHE_TTL_MS: 24 * 60 * 60 * 1000, // 24 hours
    RATE_LIMIT_DAILY: 100,  // Free tier limit
};

// Subreddits to search for TV show discussions (all streaming services)
export const TV_SUBREDDITS = [
    'television',
    'netflix',
    'NetflixBestOf',
    'DisneyPlus',
    'PrimeVideo',
    'HBOMAX',
    'Hulu',
    'AppleTVPlus',
    'ParamountPlus',
    'peacock',
    'MarvelStudios',
    'StarWars',
    'TVDetails',
    'TrueFilm'
];

// Streaming service DOM selectors (legacy - kept for backward compatibility)
// The content script now uses streamingDetector.js with per-service configs
export const STREAMING_SELECTORS = {
    // Generic selectors that work across services
    VIDEO_ELEMENT: 'video',
    // Netflix-specific (legacy)
    PLAYER_TITLE: '[data-uia="video-title"]',
    PLAYER_TITLE_ALT: 'h1[data-uia="playerTitle"]',
    EPISODE_INFO: '[data-uia="episode-title"]',
    EPISODE_INFO_ALT: '.ellipsize-text',
    PLAYER_CONTAINER: '.watch-video--player-view',
    TITLE_CARD: '.title-card-container'
};

// Alias for backward compatibility
export const NETFLIX_SELECTORS = STREAMING_SELECTORS;

// Storage keys
export const STORAGE_KEYS = {
    CURRENT_SHOW: 'currentShowInfo',
    REDDIT_THREADS: 'redditThreads',
    CACHE_DATA: 'cacheData',
    REQUEST_TIMINGS: 'requestTimings',
    USER_SETTINGS: 'userSettings',
    LAST_DETECTED: 'lastDetectedEpisode'
};

// Default user settings
export const DEFAULT_SETTINGS = {
    autoSearch: true,
    darkMode: true,
    includeMovies: true,
    spoilerWarning: true,
    maxResults: 10,
    preferredSubreddits: ['television', 'netflix', 'DisneyPlus', 'HBOMAX']
};

// Extension status
export const EXTENSION_STATUS = {
    IDLE: 'idle',
    DETECTING: 'detecting',
    SEARCHING: 'searching',
    SUCCESS: 'success',
    ERROR: 'error',
    RATE_LIMITED: 'rate_limited',
    NO_RESULTS: 'no_results'
};

// Debounce timing
export const TIMING = {
    DETECTION_DEBOUNCE_MS: 2000,
    OBSERVER_THROTTLE_MS: 500,
    SEARCH_COOLDOWN_MS: 3000
};
