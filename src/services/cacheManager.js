/**
 * Smart caching manager with TTL support
 * Uses chrome.storage.local for persistence
 */

import { REDDIT_CONFIG, STORAGE_KEYS } from '../utils/constants.js';

class CacheManager {
    constructor() {
        this.memoryCache = new Map();
        this.requestTimings = [];
    }

    /**
     * Initialize cache from storage
     */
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

            // Clean up expired entries
            await this.cleanupExpired();
        } catch (error) {
            console.error('[CacheManager] Initialization error:', error);
        }
    }

    /**
     * Get cached data for a key
     * @param {string} key - Cache key
     * @returns {Object|null} Cached data or null if not found/expired
     */
    async get(key) {
        // Check memory cache first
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
    }

    /**
     * Set cached data with TTL
     * @param {string} key - Cache key
     * @param {*} data - Data to cache
     * @param {number} ttl - Time to live in ms (default: 24 hours)
     */
    async set(key, data, ttl = REDDIT_CONFIG.CACHE_TTL_MS) {
        const cacheEntry = {
            data,
            timestamp: Date.now(),
            expiresAt: Date.now() + ttl
        };

        this.memoryCache.set(key, cacheEntry);
        await this.persistCache();
    }

    /**
     * Check if cache entry is expired
     * @param {Object} entry - Cache entry with expiresAt timestamp
     * @returns {boolean} True if expired
     */
    isExpired(entry) {
        return !entry || Date.now() > entry.expiresAt;
    }

    /**
     * Check if rate limit is exceeded
     * @returns {boolean} True if rate limit exceeded
     */
    isRateLimited() {
        const now = Date.now();

        // Filter to only include requests within the window
        this.requestTimings = this.requestTimings.filter(
            time => now - time < REDDIT_CONFIG.RATE_LIMIT_WINDOW_MS
        );

        return this.requestTimings.length >= REDDIT_CONFIG.MAX_REQUESTS_PER_MINUTE;
    }

    /**
     * Get time until rate limit resets
     * @returns {number} Milliseconds until rate limit resets
     */
    getTimeUntilReset() {
        if (this.requestTimings.length === 0) return 0;

        const oldestRequest = Math.min(...this.requestTimings);
        const resetTime = oldestRequest + REDDIT_CONFIG.RATE_LIMIT_WINDOW_MS;

        return Math.max(0, resetTime - Date.now());
    }

    /**
     * Record a new API request
     */
    async recordRequest() {
        this.requestTimings.push(Date.now());

        // Persist timings
        await chrome.storage.local.set({
            [STORAGE_KEYS.REQUEST_TIMINGS]: this.requestTimings
        });
    }

    /**
     * Clean up expired cache entries
     */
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
    }

    /**
     * Persist memory cache to chrome.storage
     */
    async persistCache() {
        const cacheObject = {};

        for (const [key, value] of this.memoryCache.entries()) {
            cacheObject[key] = value;
        }

        await chrome.storage.local.set({
            [STORAGE_KEYS.CACHE_DATA]: cacheObject
        });
    }

    /**
     * Clear all cached data
     */
    async clear() {
        this.memoryCache.clear();
        this.requestTimings = [];

        await chrome.storage.local.remove([
            STORAGE_KEYS.CACHE_DATA,
            STORAGE_KEYS.REQUEST_TIMINGS
        ]);
    }

    /**
     * Get cache statistics
     * @returns {Object} Cache stats
     */
    getStats() {
        return {
            entries: this.memoryCache.size,
            requestsInWindow: this.requestTimings.length,
            rateLimitRemaining: REDDIT_CONFIG.MAX_REQUESTS_PER_MINUTE - this.requestTimings.length,
            timeUntilReset: this.getTimeUntilReset()
        };
    }
}

// Singleton instance
const cacheManager = new CacheManager();

export default cacheManager;
export { CacheManager };
