/**
 * Reddit API Client
 * Handles searching for episode discussions with rate limiting and caching
 */

import { REDDIT_CONFIG, TV_SUBREDDITS } from '../utils/constants.js';
import { generateCacheKey } from '../utils/parseUtils.js';
import cacheManager from './cacheManager.js';

class RedditClient {
    constructor() {
        this.baseUrl = REDDIT_CONFIG.BASE_URL;
        this.userAgent = REDDIT_CONFIG.USER_AGENT;
    }

    /**
     * Build Reddit search queries for a show
     * @param {Object} showInfo - Parsed show information
     * @returns {string[]} Array of search queries to try
     */
    buildSearchQueries(showInfo) {
        if (showInfo.isMovie) {
            return [
                `"${showInfo.show}" discussion`,
                `${showInfo.show} movie discussion`,
                `${showInfo.show} ${showInfo.year || ''} discussion`
            ];
        }

        const { show, season, episode } = showInfo;
        const seasonPad = String(season).padStart(2, '0');
        const episodePad = String(episode).padStart(2, '0');

        return [
            // Most specific first
            `"${show}" S${seasonPad}E${episodePad} discussion`,
            `"${show}" season ${season} episode ${episode} discussion`,
            `${show} S${season}E${episode}`,
            `"${show}" ${season}x${episodePad}`,
            // Broader fallback
            `${show} episode ${episode} discussion`
        ];
    }

    /**
     * Search Reddit for discussions
     * @param {Object} showInfo - Parsed show information
     * @param {Object} options - Search options
     * @returns {Promise<Object>} Search results
     */
    async searchDiscussions(showInfo, options = {}) {
        const {
            limit = REDDIT_CONFIG.DEFAULT_RESULT_LIMIT,
            sort = REDDIT_CONFIG.SORT_OPTIONS.RELEVANCE,
            timeFilter = 'all',
            forceRefresh = false
        } = options;

        // Check cache first
        const cacheKey = generateCacheKey(showInfo);
        if (!forceRefresh) {
            const cached = await cacheManager.get(cacheKey);
            if (cached) {
                console.log('[RedditClient] Returning cached results for:', cacheKey);
                return {
                    success: true,
                    data: cached,
                    fromCache: true
                };
            }
        }

        // Check rate limit
        if (cacheManager.isRateLimited()) {
            const resetTime = cacheManager.getTimeUntilReset();
            return {
                success: false,
                error: `Rate limit exceeded. Try again in ${Math.ceil(resetTime / 1000)} seconds.`,
                rateLimited: true,
                resetInMs: resetTime
            };
        }

        // Build and try search queries
        const queries = this.buildSearchQueries(showInfo);
        let allPosts = [];
        let lastError = null;

        for (const query of queries) {
            try {
                const results = await this.executeSearch(query, { limit, sort, timeFilter });
                if (results.length > 0) {
                    allPosts = this.mergeAndDedup(allPosts, results);
                    // If we have enough results, stop searching
                    if (allPosts.length >= limit) break;
                }
            } catch (error) {
                console.error('[RedditClient] Search error:', error);
                lastError = error;
            }
        }

        // Also search specific TV subreddits
        for (const subreddit of TV_SUBREDDITS.slice(0, 2)) {
            try {
                const query = showInfo.isMovie
                    ? `"${showInfo.show}"`
                    : `"${showInfo.show}" S${showInfo.season}E${showInfo.episode}`;

                const results = await this.executeSubredditSearch(subreddit, query, { limit: 5, sort });
                allPosts = this.mergeAndDedup(allPosts, results);
            } catch (error) {
                console.error(`[RedditClient] Subreddit search error (${subreddit}):`, error);
            }
        }

        if (allPosts.length === 0) {
            return {
                success: true,
                data: [],
                message: 'No discussions found for this episode.',
                lastError: lastError?.message
            };
        }

        // Sort by relevance score and limit
        const sortedPosts = this.rankPosts(allPosts, showInfo).slice(0, limit);

        // Cache results
        await cacheManager.set(cacheKey, sortedPosts);

        return {
            success: true,
            data: sortedPosts,
            fromCache: false
        };
    }

    /**
     * Execute a Reddit search query
     * @param {string} query - Search query
     * @param {Object} options - Search options
     * @returns {Promise<Array>} Array of post objects
     */
    async executeSearch(query, options = {}) {
        const { limit = 10, sort = 'relevance', timeFilter = 'all' } = options;

        const params = new URLSearchParams({
            q: query,
            sort,
            t: timeFilter,
            limit: limit.toString(),
            type: 'link'
        });

        const url = `${this.baseUrl}/search.json?${params.toString()}`;

        await cacheManager.recordRequest();

        const response = await fetch(url, {
            headers: {
                'User-Agent': this.userAgent
            }
        });

        if (!response.ok) {
            throw new Error(`Reddit API error: ${response.status}`);
        }

        const data = await response.json();
        return this.parseRedditResponse(data);
    }

    /**
     * Execute a subreddit-specific search
     * @param {string} subreddit - Subreddit name
     * @param {string} query - Search query
     * @param {Object} options - Search options
     * @returns {Promise<Array>} Array of post objects
     */
    async executeSubredditSearch(subreddit, query, options = {}) {
        const { limit = 10, sort = 'relevance' } = options;

        const params = new URLSearchParams({
            q: query,
            restrict_sr: 'on',
            sort,
            limit: limit.toString()
        });

        const url = `${this.baseUrl}/r/${subreddit}/search.json?${params.toString()}`;

        await cacheManager.recordRequest();

        const response = await fetch(url, {
            headers: {
                'User-Agent': this.userAgent
            }
        });

        if (!response.ok) {
            throw new Error(`Reddit API error: ${response.status}`);
        }

        const data = await response.json();
        return this.parseRedditResponse(data);
    }

    /**
     * Parse Reddit API response into post objects
     * @param {Object} response - Raw Reddit API response
     * @returns {Array} Array of formatted post objects
     */
    parseRedditResponse(response) {
        if (!response?.data?.children) {
            return [];
        }

        return response.data.children
            .filter(child => child.kind === 't3') // Only link posts
            .map(child => {
                const post = child.data;
                return {
                    id: post.id,
                    title: post.title,
                    subreddit: post.subreddit,
                    subredditPrefixed: post.subreddit_name_prefixed,
                    url: `https://www.reddit.com${post.permalink}`,
                    permalink: post.permalink,
                    score: post.score,
                    upvoteRatio: post.upvote_ratio,
                    numComments: post.num_comments,
                    created: post.created_utc,
                    author: post.author,
                    selftext: post.selftext?.slice(0, 200) || '',
                    thumbnail: post.thumbnail,
                    isStickied: post.stickied,
                    isSpoiler: post.spoiler,
                    flair: post.link_flair_text
                };
            });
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
            : `s${showInfo.season}e${showInfo.episode}`.toLowerCase();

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

            // Official/stickied bonus
            const aOfficial = a.isStickied || a.flair?.toLowerCase().includes('official') ? 25 : 0;
            const bOfficial = b.isStickied || b.flair?.toLowerCase().includes('official') ? 25 : 0;

            // Engagement score (normalized)
            const aEngagement = Math.log(a.numComments + 1) * 5 + Math.log(a.score + 1) * 2;
            const bEngagement = Math.log(b.numComments + 1) * 5 + Math.log(b.score + 1) * 2;

            const aScore = aShowMatch + aEpMatch + aDiscuss + aOfficial + aEngagement;
            const bScore = bShowMatch + bEpMatch + bDiscuss + bOfficial + bEngagement;

            return bScore - aScore;
        });
    }
}

// Singleton instance
const redditClient = new RedditClient();

export default redditClient;
export { RedditClient };
