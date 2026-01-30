/**
 * Google Custom Search API Client
 * Searches for Reddit discussions about Netflix episodes using Google CSE
 */

import { GOOGLE_CSE_CONFIG, TV_SUBREDDITS } from '../utils/constants.js';
import { generateCacheKey } from '../utils/parseUtils.js';
import cacheManager from './cacheManager.js';

class GoogleSearchClient {
    constructor() {
        this.apiEndpoint = GOOGLE_CSE_CONFIG.API_ENDPOINT;
        this.apiKey = null;
        this.searchEngineId = null;
        this.dailyUsage = 0;
        this.lastUsageReset = null;
    }

    /**
     * Initialize with stored credentials
     */
    async initialize() {
        try {
            const result = await chrome.storage.local.get([
                'googleApiKey',
                'googleSearchEngineId',
                'googleDailyUsage',
                'googleUsageResetDate'
            ]);

            this.apiKey = result.googleApiKey || null;
            this.searchEngineId = result.googleSearchEngineId || null;
            this.dailyUsage = result.googleDailyUsage || 0;

            // Reset daily usage if it's a new day
            const today = new Date().toDateString();
            if (result.googleUsageResetDate !== today) {
                this.dailyUsage = 0;
                await chrome.storage.local.set({
                    googleDailyUsage: 0,
                    googleUsageResetDate: today
                });
            }

            console.log('[GoogleSearchClient] Initialized', {
                hasApiKey: !!this.apiKey,
                hasSearchEngineId: !!this.searchEngineId,
                dailyUsage: this.dailyUsage
            });

            return this.isConfigured();
        } catch (error) {
            console.error('[GoogleSearchClient] Initialization error:', error);
            return false;
        }
    }

    /**
     * Check if API credentials are configured
     */
    isConfigured() {
        return !!(this.apiKey && this.searchEngineId);
    }

    /**
     * Check if daily quota is exceeded
     */
    isQuotaExceeded() {
        return this.dailyUsage >= GOOGLE_CSE_CONFIG.RATE_LIMIT_DAILY;
    }

    /**
     * Get remaining queries for today
     */
    getRemainingQueries() {
        return Math.max(0, GOOGLE_CSE_CONFIG.RATE_LIMIT_DAILY - this.dailyUsage);
    }

    /**
     * Build search queries for a show
     * @param {Object} showInfo - Parsed show information
     * @returns {string[]} Array of search queries to try
     */
    buildSearchQueries(showInfo) {
        const sitePrefix = 'site:reddit.com';

        if (showInfo.isMovie) {
            return [
                `${sitePrefix} "${showInfo.show}" discussion`,
                `${sitePrefix} "${showInfo.show}" movie discussion reddit`,
                `${sitePrefix} r/movies "${showInfo.show}"`
            ];
        }

        const { show, season, episode } = showInfo;
        const seasonPad = String(season).padStart(2, '0');
        const episodePad = String(episode).padStart(2, '0');

        // Get show-specific subreddit if exists
        const showSubreddit = this.getShowSubreddit(show);

        const queries = [];

        // Add show-specific subreddit searches first (highest priority)
        if (showSubreddit) {
            queries.push(
                // Episode-specific in show subreddit
                `${sitePrefix} r/${showSubreddit} S${seasonPad}E${episodePad}`,
                // Season-level in show subreddit (broader)
                `${sitePrefix} r/${showSubreddit} season ${season} discussion`,
                // Just the show subreddit (broadest)
                `${sitePrefix} r/${showSubreddit} discussion`
            );
        }

        // Episode-specific searches (without requiring exact format)
        queries.push(
            // Standard episode format
            `${sitePrefix} "${show}" S${seasonPad}E${episodePad}`,
            // Alternative format with words
            `${sitePrefix} "${show}" season ${season} episode ${episode}`,
        );

        // Season-level searches (broader - catches general season discussions)
        queries.push(
            `${sitePrefix} "${show}" season ${season} discussion`,
            `${sitePrefix} r/television "${show}" season ${season}`,
        );

        // Show-level searches (broadest - catches any show discussion)
        queries.push(
            `${sitePrefix} "${show}" discussion reddit`,
            `${sitePrefix} r/television "${show}"`,
            `${sitePrefix} r/netflix "${show}"`,
        );

        return queries;
    }

    /**
     * Get show-specific subreddit name
     * @param {string} showName - Name of the show
     * @returns {string|null} Subreddit name or null
     */
    getShowSubreddit(showName) {
        // Common show-to-subreddit mappings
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
            'peaky blinders': 'PeakyBlinders',
            'the rookie': 'TheRookie',
            'rookie': 'TheRookie',
        };

        const normalized = showName.toLowerCase().trim();
        return showSubreddits[normalized] || null;
    }

    /**
     * Search for discussions using Google CSE
     * @param {Object} showInfo - Parsed show information
     * @param {Object} options - Search options
     * @returns {Promise<Object>} Search results
     */
    async searchDiscussions(showInfo, options = {}) {
        const {
            limit = GOOGLE_CSE_CONFIG.MAX_RESULTS_PER_QUERY,
            forceRefresh = false
        } = options;

        // Check if configured
        if (!this.isConfigured()) {
            return {
                success: false,
                error: 'Google Custom Search not configured. Please add your API Key and Search Engine ID in extension settings.',
                needsConfig: true
            };
        }

        // Check quota
        if (this.isQuotaExceeded()) {
            return {
                success: false,
                error: `Daily quota exceeded (${GOOGLE_CSE_CONFIG.RATE_LIMIT_DAILY} queries). Quota resets at midnight.`,
                quotaExceeded: true,
                remainingQueries: 0
            };
        }

        // Check cache first
        const cacheKey = generateCacheKey(showInfo);
        if (!forceRefresh) {
            const cached = await cacheManager.get(cacheKey);
            if (cached) {
                console.log('[GoogleSearchClient] Returning cached results for:', cacheKey);
                return {
                    success: true,
                    data: cached,
                    fromCache: true,
                    remainingQueries: this.getRemainingQueries()
                };
            }
        }

        // Build and try search queries
        const queries = this.buildSearchQueries(showInfo);
        let allPosts = [];
        let lastError = null;

        for (const query of queries) {
            try {
                const results = await this.executeSearch(query, { limit });
                if (results.length > 0) {
                    allPosts = this.mergeAndDedup(allPosts, results);
                    // If we have enough results, stop searching
                    if (allPosts.length >= limit) break;
                }
            } catch (error) {
                console.error('[GoogleSearchClient] Search error:', error);
                lastError = error;

                // If quota exceeded mid-search, stop
                if (error.message.includes('quota')) {
                    break;
                }
            }
        }

        if (allPosts.length === 0) {
            return {
                success: true,
                data: [],
                message: 'No discussions found for this episode.',
                lastError: lastError?.message,
                remainingQueries: this.getRemainingQueries()
            };
        }

        // Sort by relevance and limit
        const sortedPosts = this.rankPosts(allPosts, showInfo).slice(0, limit);

        // Cache results
        await cacheManager.set(cacheKey, sortedPosts);

        return {
            success: true,
            data: sortedPosts,
            fromCache: false,
            remainingQueries: this.getRemainingQueries()
        };
    }

    /**
     * Execute a Google Custom Search query
     * @param {string} query - Search query
     * @param {Object} options - Search options
     * @returns {Promise<Array>} Array of post objects
     */
    async executeSearch(query, options = {}) {
        const { limit = 10 } = options;

        const params = new URLSearchParams({
            key: this.apiKey,
            cx: this.searchEngineId,
            q: query,
            num: Math.min(limit, 10).toString() // Google CSE max is 10 per request
        });

        const url = `${this.apiEndpoint}?${params.toString()}`;

        // Track usage
        this.dailyUsage++;
        await chrome.storage.local.set({ googleDailyUsage: this.dailyUsage });

        console.log('[GoogleSearchClient] Executing search:', query);

        const response = await fetch(url);

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));

            if (response.status === 403) {
                throw new Error('API quota exceeded or invalid API key');
            } else if (response.status === 400) {
                throw new Error('Invalid search request: ' + (errorData.error?.message || 'Bad request'));
            }

            throw new Error(`Google CSE API error: ${response.status}`);
        }

        const data = await response.json();
        return this.parseGoogleResponse(data);
    }

    /**
     * Parse Google CSE response into post objects
     * @param {Object} response - Raw Google CSE response
     * @returns {Array} Array of formatted post objects
     */
    parseGoogleResponse(response) {
        if (!response?.items) {
            return [];
        }

        return response.items
            .filter(item => {
                // Only include Reddit links
                const url = item.link.toLowerCase();
                return url.includes('reddit.com') &&
                    (url.includes('/comments/') || url.includes('/r/'));
            })
            .map(item => {
                const url = item.link;
                const subreddit = this.extractSubreddit(url);

                return {
                    id: this.generatePostId(url),
                    title: item.title.replace(' : r/', ' • r/').replace(' - Reddit', ''),
                    subreddit: subreddit,
                    subredditPrefixed: subreddit ? `r/${subreddit}` : '',
                    url: url,
                    permalink: url.replace('https://www.reddit.com', ''),
                    snippet: item.snippet || '',
                    // Google doesn't provide these, but we include for consistency
                    score: null,
                    numComments: null,
                    created: null,
                    author: null,
                    selftext: item.snippet || '',
                    thumbnail: item.pagemap?.cse_thumbnail?.[0]?.src || null,
                    isStickied: false,
                    isSpoiler: item.title.toLowerCase().includes('spoiler'),
                    flair: null,
                    // Mark as from Google
                    source: 'google_cse'
                };
            });
    }

    /**
     * Extract subreddit name from Reddit URL
     * @param {string} url - Reddit URL
     * @returns {string} Subreddit name
     */
    extractSubreddit(url) {
        const match = url.match(/reddit\.com\/r\/([^\/]+)/);
        return match ? match[1] : '';
    }

    /**
     * Generate a unique ID for a post from URL
     * @param {string} url - Post URL
     * @returns {string} Generated ID
     */
    generatePostId(url) {
        // Try to extract Reddit post ID
        const match = url.match(/\/comments\/([a-z0-9]+)/i);
        if (match) {
            return match[1];
        }
        // Fallback to URL hash
        return btoa(url).slice(0, 12);
    }

    /**
     * Merge and deduplicate post arrays
     * @param {Array} existing - Existing posts
     * @param {Array} newPosts - New posts to merge
     * @returns {Array} Merged and deduped posts
     */
    mergeAndDedup(existing, newPosts) {
        const seen = new Set(existing.map(p => p.id));
        const unique = newPosts.filter(p => !seen.has(p.id));
        return [...existing, ...unique];
    }

    /**
     * Rank posts by relevance to the show
     * @param {Array} posts - Posts to rank
     * @param {Object} showInfo - Show information for relevance matching
     * @returns {Array} Sorted posts
     */
    rankPosts(posts, showInfo) {
        const showName = showInfo.show.toLowerCase();
        const seasonEp = showInfo.isMovie
            ? ''
            : `s${String(showInfo.season).padStart(2, '0')}e${String(showInfo.episode).padStart(2, '0')}`.toLowerCase();

        return posts.sort((a, b) => {
            const aTitle = a.title.toLowerCase();
            const bTitle = b.title.toLowerCase();

            // Exact show name match bonus
            const aShowMatch = aTitle.includes(showName) ? 100 : 0;
            const bShowMatch = bTitle.includes(showName) ? 100 : 0;

            // Episode match bonus
            const aEpMatch = seasonEp && aTitle.includes(seasonEp) ? 50 : 0;
            const bEpMatch = seasonEp && bTitle.includes(seasonEp) ? 50 : 0;

            // Discussion keyword bonus
            const aDiscuss = aTitle.includes('discussion') ? 30 : 0;
            const bDiscuss = bTitle.includes('discussion') ? 30 : 0;

            // Preferred subreddit bonus
            const preferredSubs = ['television', 'netflix', ...TV_SUBREDDITS];
            const aSubBonus = preferredSubs.includes(a.subreddit.toLowerCase()) ? 20 : 0;
            const bSubBonus = preferredSubs.includes(b.subreddit.toLowerCase()) ? 20 : 0;

            const aScore = aShowMatch + aEpMatch + aDiscuss + aSubBonus;
            const bScore = bShowMatch + bEpMatch + bDiscuss + bSubBonus;

            return bScore - aScore;
        });
    }

    /**
     * Test API connection with current credentials
     * @returns {Promise<Object>} Test result
     */
    async testConnection() {
        if (!this.isConfigured()) {
            return {
                success: false,
                error: 'API credentials not configured'
            };
        }

        try {
            const params = new URLSearchParams({
                key: this.apiKey,
                cx: this.searchEngineId,
                q: 'site:reddit.com test',
                num: '1'
            });

            const response = await fetch(`${this.apiEndpoint}?${params.toString()}`);

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                return {
                    success: false,
                    error: errorData.error?.message || `API error: ${response.status}`
                };
            }

            return {
                success: true,
                message: 'Connection successful!'
            };
        } catch (error) {
            return {
                success: false,
                error: error.message
            };
        }
    }
}

// Singleton instance
const googleSearchClient = new GoogleSearchClient();

export default googleSearchClient;
export { GoogleSearchClient };
