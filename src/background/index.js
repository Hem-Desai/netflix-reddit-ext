/**
 * Service Worker - Background Script
 * Handles API calls, caching, and message routing for StreamChat Extension
 * 
 * This is a bundled version for Manifest V3 service worker
 */

// ============================================
// CONSTANTS
// ============================================

const REDDIT_CONFIG = {
    BASE_URL: 'https://www.reddit.com',
    USER_AGENT: 'StreamChatExtension/2.0.0',
    MAX_REQUESTS_PER_MINUTE: 10,
    RATE_LIMIT_WINDOW_MS: 60000,
    CACHE_TTL_MS: 24 * 60 * 60 * 1000,
    DEFAULT_RESULT_LIMIT: 10
};

// Google Custom Search API Configuration
const GOOGLE_CSE_CONFIG = {
    API_ENDPOINT: 'https://www.googleapis.com/customsearch/v1',
    MAX_RESULTS_PER_QUERY: 10,
    CACHE_TTL_MS: 24 * 60 * 60 * 1000,
    RATE_LIMIT_DAILY: 100
};

const TV_SUBREDDITS = [
    'television',
    'netflix',
    'DisneyPlus',
    'PrimeVideo',
    'HBOMAX',
    'Hulu',
    'AppleTVPlus',
    'ParamountPlus',
    'peacock',
    'MarvelStudios',
    'StarWars',
    'NetflixBestOf'
];

const STORAGE_KEYS = {
    CURRENT_SHOW: 'currentShowInfo',
    REDDIT_THREADS: 'redditThreads',
    CACHE_DATA: 'cacheData',
    REQUEST_TIMINGS: 'requestTimings',
    GOOGLE_API_KEY: 'googleApiKey',
    GOOGLE_CX: 'googleSearchEngineId',
    GOOGLE_DAILY_USAGE: 'googleDailyUsage',
    GOOGLE_USAGE_RESET_DATE: 'googleUsageResetDate'
};

const MESSAGE_TYPES = {
    SHOW_DETECTED: 'SHOW_DETECTED',
    REDDIT_RESULTS: 'REDDIT_RESULTS',
    STATUS_UPDATE: 'STATUS_UPDATE',
    ERROR_OCCURRED: 'ERROR_OCCURRED',
    REQUEST_CURRENT_DATA: 'REQUEST_CURRENT_DATA',
    REFRESH_SEARCH: 'REFRESH_SEARCH',
    CLEAR_CACHE: 'CLEAR_CACHE'
};

const EXTENSION_STATUS = {
    IDLE: 'idle',
    DETECTING: 'detecting',
    SEARCHING: 'searching',
    SUCCESS: 'success',
    ERROR: 'error',
    RATE_LIMITED: 'rate_limited',
    QUOTA_EXCEEDED: 'quota_exceeded',
    NEEDS_CONFIG: 'needs_config',
    NO_RESULTS: 'no_results'
};

// ============================================
// CACHE MANAGER
// ============================================

const cacheManager = {
    memoryCache: new Map(),
    requestTimings: [],

    async initialize() {
        try {
            const stored = await chrome.storage.local.get([
                STORAGE_KEYS.CACHE_DATA,
                STORAGE_KEYS.REQUEST_TIMINGS
            ]);

            if (stored[STORAGE_KEYS.CACHE_DATA]) {
                const cacheData = stored[STORAGE_KEYS.CACHE_DATA];
                for (const [key, value] of Object.entries(cacheData)) {
                    this.memoryCache.set(key, value);
                }
            }

            if (stored[STORAGE_KEYS.REQUEST_TIMINGS]) {
                this.requestTimings = stored[STORAGE_KEYS.REQUEST_TIMINGS];
            }

            await this.cleanupExpired();
        } catch (error) {
            console.error('[CacheManager] Initialization error:', error);
        }
    },

    async get(key) {
        if (this.memoryCache.has(key)) {
            const cached = this.memoryCache.get(key);

            if (this.isExpired(cached)) {
                this.memoryCache.delete(key);
                await this.persistCache();
                return null;
            }

            return cached.data;
        }
        return null;
    },

    async set(key, data, ttl = REDDIT_CONFIG.CACHE_TTL_MS) {
        const cacheEntry = {
            data,
            timestamp: Date.now(),
            expiresAt: Date.now() + ttl
        };

        this.memoryCache.set(key, cacheEntry);
        await this.persistCache();
    },

    isExpired(entry) {
        return !entry || Date.now() > entry.expiresAt;
    },

    isRateLimited() {
        const now = Date.now();
        this.requestTimings = this.requestTimings.filter(
            time => now - time < REDDIT_CONFIG.RATE_LIMIT_WINDOW_MS
        );
        return this.requestTimings.length >= REDDIT_CONFIG.MAX_REQUESTS_PER_MINUTE;
    },

    getTimeUntilReset() {
        if (this.requestTimings.length === 0) return 0;
        const oldestRequest = Math.min(...this.requestTimings);
        const resetTime = oldestRequest + REDDIT_CONFIG.RATE_LIMIT_WINDOW_MS;
        return Math.max(0, resetTime - Date.now());
    },

    async recordRequest() {
        this.requestTimings.push(Date.now());
        await chrome.storage.local.set({
            [STORAGE_KEYS.REQUEST_TIMINGS]: this.requestTimings
        });
    },

    async cleanupExpired() {
        let hasChanges = false;
        for (const [key, entry] of this.memoryCache.entries()) {
            if (this.isExpired(entry)) {
                this.memoryCache.delete(key);
                hasChanges = true;
            }
        }
        if (hasChanges) {
            await this.persistCache();
        }
    },

    async persistCache() {
        const cacheObject = {};
        for (const [key, value] of this.memoryCache.entries()) {
            cacheObject[key] = value;
        }
        await chrome.storage.local.set({
            [STORAGE_KEYS.CACHE_DATA]: cacheObject
        });
    },

    async clear() {
        this.memoryCache.clear();
        this.requestTimings = [];
        await chrome.storage.local.remove([
            STORAGE_KEYS.CACHE_DATA,
            STORAGE_KEYS.REQUEST_TIMINGS
        ]);
    },

    getStats() {
        return {
            entries: this.memoryCache.size,
            requestsInWindow: this.requestTimings.length,
            rateLimitRemaining: REDDIT_CONFIG.MAX_REQUESTS_PER_MINUTE - this.requestTimings.length,
            timeUntilReset: this.getTimeUntilReset()
        };
    }
};

// ============================================
// STORAGE MANAGER
// ============================================

const storageManager = {
    async get(key) {
        const result = await chrome.storage.local.get(key);
        return result[key];
    },

    async set(key, value) {
        await chrome.storage.local.set({ [key]: value });
    },

    async getCurrentShow() {
        return this.get(STORAGE_KEYS.CURRENT_SHOW);
    },

    async setCurrentShow(showInfo) {
        await this.set(STORAGE_KEYS.CURRENT_SHOW, showInfo);
    },

    async getRedditThreads() {
        return this.get(STORAGE_KEYS.REDDIT_THREADS) || [];
    },

    async setRedditThreads(threads) {
        await this.set(STORAGE_KEYS.REDDIT_THREADS, threads);
    },

    async getExtensionState() {
        const data = await chrome.storage.local.get([
            STORAGE_KEYS.CURRENT_SHOW,
            STORAGE_KEYS.REDDIT_THREADS
        ]);

        return {
            currentShow: data[STORAGE_KEYS.CURRENT_SHOW] || null,
            redditThreads: data[STORAGE_KEYS.REDDIT_THREADS] || [],
            timestamp: Date.now()
        };
    }
};

// ============================================
// REDDIT CLIENT
// ============================================

const redditClient = {
    generateCacheKey(showInfo) {
        if (!showInfo) return null;
        if (showInfo.isMovie) {
            return `movie:${showInfo.show.toLowerCase().replace(/\s+/g, '-')}`;
        }
        const normalizedShow = showInfo.show.toLowerCase().replace(/\s+/g, '-');
        return `show:${normalizedShow}:s${showInfo.season}e${showInfo.episode}`;
    },

    // Generate flexible queries for subreddit-specific searches
    buildSubredditQueries(showInfo) {
        if (showInfo.isMovie) {
            return [
                `"${showInfo.show}"`,
                showInfo.show
            ];
        }

        const { show, season, episode } = showInfo;
        const sPad = String(season).padStart(2, '0');
        const ePad = String(episode).padStart(2, '0');

        return [
            `"${show}" S${sPad}E${ePad}`,
            `${show} S${season}E${episode}`,
            `"${show}" season ${season}`,
            `"${show}"`
        ];
    },

    buildSearchQueries(showInfo) {
        const queries = [];

        if (showInfo.isMovie) {
            // Movie queries - from specific to broad
            queries.push(
                `"${showInfo.show}" discussion`,
                `"${showInfo.show}" movie discussion`,
                `${showInfo.show} movie reddit`,
                `${showInfo.show} discussion`
            );
            if (showInfo.year) {
                queries.unshift(`"${showInfo.show}" ${showInfo.year} discussion`);
            }
            return queries;
        }

        const { show, season, episode, episodeTitle } = showInfo;
        const sPad = String(season).padStart(2, '0');
        const ePad = String(episode).padStart(2, '0');

        // Strategy 1: Exact episode match (multiple formats)
        queries.push(
            `"${show}" S${sPad}E${ePad} discussion`,
            `"${show}" S${season}E${episode} discussion`,
            `"${show}" season ${season} episode ${episode} discussion`
        );

        // Strategy 2: Episode title if available
        if (episodeTitle) {
            queries.push(
                `"${show}" "${episodeTitle}" discussion`,
                `${show} ${episodeTitle} episode discussion`
            );
        }

        // Strategy 3: Season-level discussions (helpful for episode threads)
        queries.push(
            `"${show}" season ${season} discussion`,
            `"${show}" S${sPad} discussion thread`
        );

        // Strategy 4: Show-name only with discussion keywords
        queries.push(
            `"${show}" episode discussion`,
            `${show} discussion thread`
        );

        // Strategy 5: Alternate number formats
        queries.push(
            `${show} ${season}x${ePad}`,
            `${show} ${season}.${episode}`
        );

        return queries;
    },

    async searchDiscussions(showInfo, options = {}) {
        const {
            limit = REDDIT_CONFIG.DEFAULT_RESULT_LIMIT,
            forceRefresh = false
        } = options;

        const cacheKey = this.generateCacheKey(showInfo);

        if (!forceRefresh) {
            const cached = await cacheManager.get(cacheKey);
            if (cached) {
                console.log('[RedditClient] Returning cached results for:', cacheKey);
                return { success: true, data: cached, fromCache: true };
            }
        }

        if (cacheManager.isRateLimited()) {
            const resetTime = cacheManager.getTimeUntilReset();
            return {
                success: false,
                error: `Rate limit exceeded. Try again in ${Math.ceil(resetTime / 1000)} seconds.`,
                rateLimited: true,
                resetInMs: resetTime
            };
        }

        const queries = this.buildSearchQueries(showInfo);
        let allPosts = [];

        for (const query of queries) {
            try {
                const results = await this.executeSearch(query, { limit });
                if (results.length > 0) {
                    allPosts = this.mergeAndDedup(allPosts, results);
                    if (allPosts.length >= limit) break;
                }
            } catch (error) {
                console.error('[RedditClient] Search error:', error);
            }
        }

        // Search in TV subreddits with flexible queries
        const subredditQueries = this.buildSubredditQueries(showInfo);
        for (const subreddit of TV_SUBREDDITS.slice(0, 5)) { // Limit to top 5 subreddits
            if (allPosts.length >= limit) break;
            try {
                for (const query of subredditQueries) {
                    if (allPosts.length >= limit) break;
                    const results = await this.executeSubredditSearch(subreddit, query, { limit: 5 });
                    allPosts = this.mergeAndDedup(allPosts, results);
                }
            } catch (error) {
                console.error(`[RedditClient] Subreddit search error (${subreddit}):`, error);
            }
        }

        if (allPosts.length === 0) {
            return { success: true, data: [], message: 'No discussions found.' };
        }

        const sortedPosts = this.rankPosts(allPosts, showInfo).slice(0, limit);
        await cacheManager.set(cacheKey, sortedPosts);

        return { success: true, data: sortedPosts, fromCache: false };
    },

    async executeSearch(query, options = {}) {
        const { limit = 10 } = options;

        const params = new URLSearchParams({
            q: query,
            sort: 'relevance',
            t: 'all',
            limit: limit.toString(),
            type: 'link'
        });

        const url = `${REDDIT_CONFIG.BASE_URL}/search.json?${params.toString()}`;

        await cacheManager.recordRequest();

        const response = await fetch(url, {
            headers: { 'User-Agent': REDDIT_CONFIG.USER_AGENT }
        });

        if (!response.ok) {
            throw new Error(`Reddit API error: ${response.status}`);
        }

        const data = await response.json();
        return this.parseRedditResponse(data);
    },

    async executeSubredditSearch(subreddit, query, options = {}) {
        const { limit = 10 } = options;

        const params = new URLSearchParams({
            q: query,
            restrict_sr: 'on',
            sort: 'relevance',
            limit: limit.toString()
        });

        const url = `${REDDIT_CONFIG.BASE_URL}/r/${subreddit}/search.json?${params.toString()}`;

        await cacheManager.recordRequest();

        const response = await fetch(url, {
            headers: { 'User-Agent': REDDIT_CONFIG.USER_AGENT }
        });

        if (!response.ok) {
            throw new Error(`Reddit API error: ${response.status}`);
        }

        const data = await response.json();
        return this.parseRedditResponse(data);
    },

    parseRedditResponse(response) {
        if (!response?.data?.children) {
            return [];
        }

        return response.data.children
            .filter(child => child.kind === 't3')
            .map(child => {
                const post = child.data;
                return {
                    id: post.id,
                    title: post.title,
                    subreddit: post.subreddit,
                    url: `https://www.reddit.com${post.permalink}`,
                    score: post.score,
                    numComments: post.num_comments,
                    created: post.created_utc,
                    author: post.author,
                    isSpoiler: post.spoiler,
                    flair: post.link_flair_text
                };
            });
    },

    mergeAndDedup(existing, newPosts) {
        const seen = new Set(existing.map(p => p.id));
        const unique = newPosts.filter(p => !seen.has(p.id));
        return [...existing, ...unique];
    },

    rankPosts(posts, showInfo) {
        const showName = showInfo.show.toLowerCase();
        const season = showInfo.season;
        const episode = showInfo.episode;
        const episodeTitle = showInfo.episodeTitle?.toLowerCase() || '';

        // Build multiple episode format patterns
        const sPad = season ? String(season).padStart(2, '0') : '';
        const ePad = episode ? String(episode).padStart(2, '0') : '';
        const episodePatterns = showInfo.isMovie ? [] : [
            `s${sPad}e${ePad}`,
            `s${season}e${episode}`,
            `${season}x${ePad}`,
            `${season}x${episode}`,
            `season ${season} episode ${episode}`,
            `season ${season}`,
            `s${sPad}`
        ];

        return posts.sort((a, b) => {
            const aTitle = a.title.toLowerCase();
            const bTitle = b.title.toLowerCase();

            // Show name match (highest weight)
            const aShowMatch = aTitle.includes(showName) ? 100 : 0;
            const bShowMatch = bTitle.includes(showName) ? 100 : 0;

            // Exact episode match (multiple formats)
            let aEpMatch = 0;
            let bEpMatch = 0;
            for (const pattern of episodePatterns.slice(0, 4)) { // Exact patterns
                if (aTitle.includes(pattern)) aEpMatch = Math.max(aEpMatch, 60);
                if (bTitle.includes(pattern)) bEpMatch = Math.max(bEpMatch, 60);
            }
            // Season-level match (partial credit)
            for (const pattern of episodePatterns.slice(4)) {
                if (aTitle.includes(pattern) && aEpMatch === 0) aEpMatch = 30;
                if (bTitle.includes(pattern) && bEpMatch === 0) bEpMatch = 30;
            }

            // Episode title match
            const aEpTitle = episodeTitle && aTitle.includes(episodeTitle) ? 40 : 0;
            const bEpTitle = episodeTitle && bTitle.includes(episodeTitle) ? 40 : 0;

            // Discussion thread indicator
            const aDiscuss = aTitle.includes('discussion') || aTitle.includes('episode') ? 25 : 0;
            const bDiscuss = bTitle.includes('discussion') || bTitle.includes('episode') ? 25 : 0;

            // Official thread indicators
            const aOfficial = (aTitle.includes('official') || aTitle.includes('[discussion]')) ? 20 : 0;
            const bOfficial = (bTitle.includes('official') || bTitle.includes('[discussion]')) ? 20 : 0;

            // Engagement score (comments weighted more than votes)
            const aEngagement = Math.log(a.numComments + 1) * 5 + Math.log(a.score + 1) * 2;
            const bEngagement = Math.log(b.numComments + 1) * 5 + Math.log(b.score + 1) * 2;

            const aScore = aShowMatch + aEpMatch + aEpTitle + aDiscuss + aOfficial + aEngagement;
            const bScore = bShowMatch + bEpMatch + bEpTitle + bDiscuss + bOfficial + bEngagement;

            return bScore - aScore;
        });
    }
};

// ============================================
// GOOGLE SEARCH CLIENT
// ============================================

const googleSearchClient = {
    apiKey: null,
    searchEngineId: null,
    dailyUsage: 0,
    lastUsageReset: null,

    async initialize() {
        try {
            const result = await chrome.storage.local.get([
                STORAGE_KEYS.GOOGLE_API_KEY,
                STORAGE_KEYS.GOOGLE_CX,
                STORAGE_KEYS.GOOGLE_DAILY_USAGE,
                STORAGE_KEYS.GOOGLE_USAGE_RESET_DATE
            ]);

            this.apiKey = result[STORAGE_KEYS.GOOGLE_API_KEY] || null;
            this.searchEngineId = result[STORAGE_KEYS.GOOGLE_CX] || null;
            this.dailyUsage = result[STORAGE_KEYS.GOOGLE_DAILY_USAGE] || 0;

            // Reset daily usage if new day
            const today = new Date().toDateString();
            if (result[STORAGE_KEYS.GOOGLE_USAGE_RESET_DATE] !== today) {
                this.dailyUsage = 0;
                await chrome.storage.local.set({
                    [STORAGE_KEYS.GOOGLE_DAILY_USAGE]: 0,
                    [STORAGE_KEYS.GOOGLE_USAGE_RESET_DATE]: today
                });
            }

            console.log('[GoogleSearchClient] Initialized:', {
                hasApiKey: !!this.apiKey,
                hasCX: !!this.searchEngineId,
                dailyUsage: this.dailyUsage
            });

            return this.isConfigured();
        } catch (error) {
            console.error('[GoogleSearchClient] Init error:', error);
            return false;
        }
    },

    isConfigured() {
        return !!(this.apiKey && this.searchEngineId);
    },

    isQuotaExceeded() {
        return this.dailyUsage >= GOOGLE_CSE_CONFIG.RATE_LIMIT_DAILY;
    },

    getRemainingQueries() {
        return Math.max(0, GOOGLE_CSE_CONFIG.RATE_LIMIT_DAILY - this.dailyUsage);
    },

    getShowSubreddit(showName) {
        const showSubreddits = {
            'stranger things': 'StrangerThings',
            'breaking bad': 'breakingbad',
            'the witcher': 'witcher',
            'squid game': 'squidgame',
            'wednesday': 'WednesdayTVSeries',
            'the crown': 'TheCrown',
            'bridgerton': 'BridgertonNetflix',
            'cobra kai': 'cobrakai',
            'you': 'YouOnLifetime',
            'ozark': 'Ozark',
            'dark': 'DarK',
            'money heist': 'LaCasaDePapel',
            'the umbrella academy': 'UmbrellaAcademy',
            'black mirror': 'blackmirror',
            'narcos': 'narcos',
            'peaky blinders': 'PeakyBlinders'
        };
        return showSubreddits[showName.toLowerCase().trim()] || null;
    },

    buildSearchQueries(showInfo) {
        const site = 'site:reddit.com';
        const queries = [];

        if (showInfo.isMovie) {
            queries.push(
                `${site} "${showInfo.show}" discussion`,
                `${site} r/movies "${showInfo.show}"`,
                `${site} "${showInfo.show}" movie review`,
                `${site} ${showInfo.show} discussion thread`
            );
            if (showInfo.year) {
                queries.unshift(`${site} "${showInfo.show}" ${showInfo.year} discussion`);
            }
            return queries;
        }

        const { show, season, episode, episodeTitle } = showInfo;
        const sPad = String(season).padStart(2, '0');
        const ePad = String(episode).padStart(2, '0');
        const showSub = this.getShowSubreddit(show);

        // Strategy 1: Show-specific subreddit (highest priority)
        if (showSub) {
            queries.push(`${site} r/${showSub} S${sPad}E${ePad} discussion`);
            queries.push(`${site} r/${showSub} season ${season} episode ${episode}`);
        }

        // Strategy 2: Exact episode format variations
        queries.push(
            `${site} "${show}" S${sPad}E${ePad} discussion`,
            `${site} r/television "${show}" S${sPad}E${ePad}`,
            `${site} "${show}" season ${season} episode ${episode}`
        );

        // Strategy 3: Episode title if available
        if (episodeTitle) {
            queries.push(`${site} "${show}" "${episodeTitle}" discussion`);
        }

        // Strategy 4: Season-level (broader match)
        queries.push(
            `${site} "${show}" season ${season} discussion`,
            `${site} r/television "${show}" season ${season}`
        );

        // Strategy 5: Show-only with discussion keywords (broadest)
        queries.push(
            `${site} "${show}" episode discussion thread`,
            `${site} r/television "${show}" discussion`
        );

        return queries;
    },

    async searchDiscussions(showInfo, options = {}) {
        const { limit = GOOGLE_CSE_CONFIG.MAX_RESULTS_PER_QUERY, forceRefresh = false } = options;

        // Refresh credentials
        await this.initialize();

        if (!this.isConfigured()) {
            return {
                success: false,
                error: 'Google API not configured. Please add your API Key and Search Engine ID in extension settings.',
                needsConfig: true
            };
        }

        if (this.isQuotaExceeded()) {
            return {
                success: false,
                error: `Daily quota exceeded (${GOOGLE_CSE_CONFIG.RATE_LIMIT_DAILY} queries). Resets at midnight.`,
                quotaExceeded: true
            };
        }

        // Check cache
        const cacheKey = redditClient.generateCacheKey(showInfo);
        if (!forceRefresh) {
            const cached = await cacheManager.get(cacheKey);
            if (cached) {
                console.log('[GoogleSearchClient] Returning cached results');
                return { success: true, data: cached, fromCache: true, remainingQueries: this.getRemainingQueries() };
            }
        }

        const queries = this.buildSearchQueries(showInfo);
        let allPosts = [];
        let lastError = null;

        for (const query of queries) {
            try {
                const results = await this.executeSearch(query, { limit });
                if (results.length > 0) {
                    allPosts = this.mergeAndDedup(allPosts, results);
                    if (allPosts.length >= limit) break;
                }
            } catch (error) {
                console.error('[GoogleSearchClient] Search error:', error);
                lastError = error;
                if (error.message.includes('quota')) break;
            }
        }

        if (allPosts.length === 0) {
            return {
                success: true,
                data: [],
                message: 'No discussions found.',
                lastError: lastError?.message,
                remainingQueries: this.getRemainingQueries()
            };
        }

        const sortedPosts = this.rankPosts(allPosts, showInfo).slice(0, limit);
        await cacheManager.set(cacheKey, sortedPosts);

        return { success: true, data: sortedPosts, fromCache: false, remainingQueries: this.getRemainingQueries() };
    },

    async executeSearch(query, options = {}) {
        const { limit = 10 } = options;

        const params = new URLSearchParams({
            key: this.apiKey,
            cx: this.searchEngineId,
            q: query,
            num: Math.min(limit, 10).toString()
        });

        // Track usage
        this.dailyUsage++;
        await chrome.storage.local.set({ [STORAGE_KEYS.GOOGLE_DAILY_USAGE]: this.dailyUsage });

        console.log('[GoogleSearchClient] Executing search:', query);

        const response = await fetch(`${GOOGLE_CSE_CONFIG.API_ENDPOINT}?${params.toString()}`);

        if (!response.ok) {
            if (response.status === 403) throw new Error('API quota exceeded or invalid key');
            if (response.status === 400) throw new Error('Invalid search request');
            throw new Error(`Google API error: ${response.status}`);
        }

        const data = await response.json();
        return this.parseGoogleResponse(data);
    },

    parseGoogleResponse(response) {
        if (!response?.items) return [];

        return response.items
            .filter(item => {
                const url = item.link.toLowerCase();
                return url.includes('reddit.com') && (url.includes('/comments/') || url.includes('/r/'));
            })
            .map(item => {
                const url = item.link;
                const subMatch = url.match(/reddit\.com\/r\/([^\/]+)/);
                const subreddit = subMatch ? subMatch[1] : '';
                const idMatch = url.match(/\/comments\/([a-z0-9]+)/i);
                const id = idMatch ? idMatch[1] : btoa(url).slice(0, 12);

                return {
                    id,
                    title: item.title.replace(' : r/', ' • r/').replace(' - Reddit', ''),
                    subreddit,
                    subredditPrefixed: subreddit ? `r/${subreddit}` : '',
                    url,
                    permalink: url.replace('https://www.reddit.com', ''),
                    snippet: item.snippet || '',
                    score: null,
                    numComments: null,
                    created: null,
                    author: null,
                    selftext: item.snippet || '',
                    isSpoiler: item.title.toLowerCase().includes('spoiler'),
                    flair: null,
                    source: 'google_cse'
                };
            });
    },

    mergeAndDedup(existing, newPosts) {
        const seen = new Set(existing.map(p => p.id));
        return [...existing, ...newPosts.filter(p => !seen.has(p.id))];
    },

    rankPosts(posts, showInfo) {
        const showName = showInfo.show.toLowerCase();
        const seasonEp = showInfo.isMovie ? '' : `s${String(showInfo.season).padStart(2, '0')}e${String(showInfo.episode).padStart(2, '0')}`.toLowerCase();

        return posts.sort((a, b) => {
            const aTitle = a.title.toLowerCase();
            const bTitle = b.title.toLowerCase();

            let aScore = 0, bScore = 0;
            if (aTitle.includes(showName)) aScore += 100;
            if (bTitle.includes(showName)) bScore += 100;
            if (seasonEp && aTitle.includes(seasonEp)) aScore += 50;
            if (seasonEp && bTitle.includes(seasonEp)) bScore += 50;
            if (aTitle.includes('discussion')) aScore += 30;
            if (bTitle.includes('discussion')) bScore += 30;
            if (TV_SUBREDDITS.includes(a.subreddit.toLowerCase())) aScore += 20;
            if (TV_SUBREDDITS.includes(b.subreddit.toLowerCase())) bScore += 20;

            return bScore - aScore;
        });
    }
};

// ============================================
// MESSAGE HANDLER
// ============================================

const messageHandler = {
    currentStatus: EXTENSION_STATUS.IDLE,

    init() {
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
            this.handleMessage(message, sender, sendResponse);
            return true;
        });
        console.log('[MessageHandler] Initialized');
    },

    async handleMessage(message, sender, sendResponse) {
        console.log('[MessageHandler] Received:', message.type);

        try {
            let response;

            switch (message.type) {
                case MESSAGE_TYPES.SHOW_DETECTED:
                    response = await this.handleShowDetected(message.payload);
                    break;

                case MESSAGE_TYPES.REQUEST_CURRENT_DATA:
                    response = await this.handleRequestCurrentData();
                    break;

                case MESSAGE_TYPES.REFRESH_SEARCH:
                    response = await this.handleRefreshSearch(message.payload);
                    break;

                case MESSAGE_TYPES.CLEAR_CACHE:
                    response = await this.handleClearCache();
                    break;

                default:
                    response = { success: false, error: `Unknown message type: ${message.type}` };
            }

            sendResponse(response);
        } catch (error) {
            console.error('[MessageHandler] Error:', error);
            sendResponse({ success: false, error: error.message });
        }
    },

    async handleShowDetected(payload) {
        const { showInfo, videoId, url } = payload;
        console.log('[MessageHandler] Show detected:', showInfo);

        this.updateStatus(EXTENSION_STATUS.SEARCHING);

        await storageManager.setCurrentShow({
            ...showInfo,
            videoId,
            url,
            detectedAt: Date.now()
        });

        try {
            // Try Google CSE first (primary method)
            let result = await googleSearchClient.searchDiscussions(showInfo);

            // If Google needs config, notify but don't fallback automatically
            if (result.needsConfig) {
                this.updateStatus(EXTENSION_STATUS.NEEDS_CONFIG);
                return {
                    success: false,
                    needsConfig: true,
                    error: result.error
                };
            }

            // If Google quota exceeded, try Reddit fallback
            if (result.quotaExceeded) {
                console.log('[MessageHandler] Google quota exceeded, trying Reddit fallback...');
                result = await redditClient.searchDiscussions(showInfo);
            }

            if (result.success) {
                await storageManager.setRedditThreads(result.data);

                this.updateStatus(
                    result.data.length > 0
                        ? EXTENSION_STATUS.SUCCESS
                        : EXTENSION_STATUS.NO_RESULTS
                );

                this.notifyPopup(MESSAGE_TYPES.REDDIT_RESULTS, {
                    showInfo,
                    threads: result.data,
                    fromCache: result.fromCache,
                    remainingQueries: result.remainingQueries
                });

                return {
                    success: true,
                    data: {
                        threadCount: result.data.length,
                        fromCache: result.fromCache,
                        remainingQueries: result.remainingQueries
                    }
                };
            } else if (result.rateLimited) {
                this.updateStatus(EXTENSION_STATUS.RATE_LIMITED);
                return {
                    success: false,
                    data: { rateLimited: true, resetInMs: result.resetInMs },
                    error: result.error
                };
            } else {
                this.updateStatus(EXTENSION_STATUS.ERROR);
                return { success: false, error: result.error };
            }
        } catch (error) {
            this.updateStatus(EXTENSION_STATUS.ERROR);
            return { success: false, error: error.message };
        }
    },

    async handleRequestCurrentData() {
        const state = await storageManager.getExtensionState();
        const cacheStats = cacheManager.getStats();

        return {
            success: true,
            data: { ...state, status: this.currentStatus, cacheStats }
        };
    },

    async handleRefreshSearch(payload = {}) {
        const currentShow = await storageManager.getCurrentShow();

        if (!currentShow) {
            return { success: false, error: 'No show currently detected' };
        }

        // Try Google CSE first
        let result = await googleSearchClient.searchDiscussions(currentShow, {
            forceRefresh: true,
            ...payload
        });

        // Fallback to Reddit if Google quota exceeded
        if (result.quotaExceeded) {
            result = await redditClient.searchDiscussions(currentShow, {
                forceRefresh: true,
                ...payload
            });
        }

        if (result.success) {
            await storageManager.setRedditThreads(result.data);

            this.notifyPopup(MESSAGE_TYPES.REDDIT_RESULTS, {
                showInfo: currentShow,
                threads: result.data,
                fromCache: false,
                remainingQueries: result.remainingQueries
            });

            return { success: true, data: { threadCount: result.data.length } };
        }

        return { success: false, error: result.error };
    },

    async handleClearCache() {
        await cacheManager.clear();
        return { success: true, data: { message: 'Cache cleared' } };
    },

    updateStatus(status) {
        this.currentStatus = status;
        this.updateBadge(status);
    },

    updateBadge(status) {
        const badgeConfig = {
            [EXTENSION_STATUS.SEARCHING]: { text: '...', color: '#3498db' },
            [EXTENSION_STATUS.SUCCESS]: { text: '✓', color: '#2ecc71' },
            [EXTENSION_STATUS.NO_RESULTS]: { text: '0', color: '#95a5a6' },
            [EXTENSION_STATUS.ERROR]: { text: '!', color: '#e74c3c' },
            [EXTENSION_STATUS.RATE_LIMITED]: { text: '⏳', color: '#f39c12' },
            [EXTENSION_STATUS.QUOTA_EXCEEDED]: { text: '⚠', color: '#f39c12' },
            [EXTENSION_STATUS.NEEDS_CONFIG]: { text: '⚙', color: '#9b59b6' },
            [EXTENSION_STATUS.IDLE]: { text: '', color: '#141414' }
        };

        const config = badgeConfig[status] || badgeConfig[EXTENSION_STATUS.IDLE];

        chrome.action.setBadgeText({ text: config.text });
        chrome.action.setBadgeBackgroundColor({ color: config.color });
    },

    notifyPopup(type, payload) {
        chrome.runtime.sendMessage({ type, payload }).catch(() => {
            // Popup not open
        });
    }
};

// ============================================
// BACKGROUND SERVICE
// ============================================

const backgroundService = {
    isInitialized: false,

    async init() {
        if (this.isInitialized) {
            console.log('[BackgroundService] Already initialized');
            return;
        }

        console.log('[BackgroundService] Initializing...');

        await cacheManager.initialize();
        console.log('[BackgroundService] Cache manager initialized');

        await googleSearchClient.initialize();
        console.log('[BackgroundService] Google Search Client initialized');

        messageHandler.init();
        console.log('[BackgroundService] Message handler initialized');

        this.setupLifecycleHandlers();
        this.setupContextMenus();

        this.isInitialized = true;
        console.log('[BackgroundService] Initialization complete');
    },

    setupLifecycleHandlers() {
        chrome.runtime.onInstalled.addListener((details) => {
            console.log('[BackgroundService] Extension installed/updated:', details.reason);

            if (details.reason === 'install') {
                chrome.action.setBadgeText({ text: 'NEW' });
                chrome.action.setBadgeBackgroundColor({ color: '#e50914' });
                setTimeout(() => {
                    chrome.action.setBadgeText({ text: '' });
                }, 5000);
            }
        });

        chrome.runtime.onStartup.addListener(() => {
            console.log('[BackgroundService] Chrome started');
        });
    },

    setupContextMenus() {
        chrome.contextMenus.removeAll(() => {
            chrome.contextMenus.create({
                id: 'find-discussions',
                title: 'Find Reddit Discussions',
                contexts: ['page'],
                documentUrlPatterns: ['https://www.netflix.com/*']
            });
        });

        chrome.contextMenus.onClicked.addListener((info, tab) => {
            if (info.menuItemId === 'find-discussions') {
                chrome.tabs.sendMessage(tab.id, {
                    type: MESSAGE_TYPES.REQUEST_CURRENT_DATA
                }).catch(error => {
                    console.error('[BackgroundService] Failed to send to content script:', error);
                });
            }
        });
    }
};

// Initialize
backgroundService.init();
