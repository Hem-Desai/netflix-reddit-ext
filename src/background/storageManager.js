/**
 * Chrome Storage Manager
 * Abstraction layer for chrome.storage operations
 */

import { STORAGE_KEYS, DEFAULT_SETTINGS } from '../utils/constants.js';

class StorageManager {
    /**
     * Get value from storage
     * @param {string} key - Storage key
     * @returns {Promise<*>} Stored value
     */
    async get(key) {
        const result = await chrome.storage.local.get(key);
        return result[key];
    }

    /**
     * Get multiple values from storage
     * @param {string[]} keys - Array of storage keys
     * @returns {Promise<Object>} Object with key-value pairs
     */
    async getMultiple(keys) {
        return chrome.storage.local.get(keys);
    }

    /**
     * Set value in storage
     * @param {string} key - Storage key
     * @param {*} value - Value to store
     */
    async set(key, value) {
        await chrome.storage.local.set({ [key]: value });
    }

    /**
     * Set multiple values in storage
     * @param {Object} data - Object with key-value pairs to store
     */
    async setMultiple(data) {
        await chrome.storage.local.set(data);
    }

    /**
     * Remove value from storage
     * @param {string} key - Storage key to remove
     */
    async remove(key) {
        await chrome.storage.local.remove(key);
    }

    /**
     * Clear all extension storage
     */
    async clear() {
        await chrome.storage.local.clear();
    }

    // Convenience methods for common operations

    /**
     * Get current show info
     * @returns {Promise<Object|null>} Current show info
     */
    async getCurrentShow() {
        return this.get(STORAGE_KEYS.CURRENT_SHOW);
    }

    /**
     * Set current show info
     * @param {Object} showInfo - Show information
     */
    async setCurrentShow(showInfo) {
        await this.set(STORAGE_KEYS.CURRENT_SHOW, showInfo);
    }

    /**
     * Get Reddit threads
     * @returns {Promise<Array>} Array of Reddit threads
     */
    async getRedditThreads() {
        return this.get(STORAGE_KEYS.REDDIT_THREADS) || [];
    }

    /**
     * Set Reddit threads
     * @param {Array} threads - Array of thread objects
     */
    async setRedditThreads(threads) {
        await this.set(STORAGE_KEYS.REDDIT_THREADS, threads);
    }

    /**
     * Get user settings
     * @returns {Promise<Object>} User settings with defaults
     */
    async getSettings() {
        const stored = await this.get(STORAGE_KEYS.USER_SETTINGS);
        return { ...DEFAULT_SETTINGS, ...stored };
    }

    /**
     * Update user settings
     * @param {Object} updates - Settings to update
     */
    async updateSettings(updates) {
        const current = await this.getSettings();
        await this.set(STORAGE_KEYS.USER_SETTINGS, { ...current, ...updates });
    }

    /**
     * Get extension state (show + threads)
     * @returns {Promise<Object>} Current extension state
     */
    async getExtensionState() {
        const data = await this.getMultiple([
            STORAGE_KEYS.CURRENT_SHOW,
            STORAGE_KEYS.REDDIT_THREADS
        ]);

        return {
            currentShow: data[STORAGE_KEYS.CURRENT_SHOW] || null,
            redditThreads: data[STORAGE_KEYS.REDDIT_THREADS] || [],
            timestamp: Date.now()
        };
    }
}

// Export singleton instance
const storageManager = new StorageManager();

export default storageManager;
export { StorageManager };
