/**
 * Message types for Chrome runtime messaging
 * Ensures type-safe communication between extension components
 */

export const MESSAGE_TYPES = {
    // Content Script → Service Worker
    SHOW_DETECTED: 'SHOW_DETECTED',
    EPISODE_CHANGED: 'EPISODE_CHANGED',
    PLAYBACK_STARTED: 'PLAYBACK_STARTED',
    PLAYBACK_STOPPED: 'PLAYBACK_STOPPED',

    // Service Worker → Popup
    REDDIT_RESULTS: 'REDDIT_RESULTS',
    STATUS_UPDATE: 'STATUS_UPDATE',
    ERROR_OCCURRED: 'ERROR_OCCURRED',

    // Popup → Service Worker
    REQUEST_CURRENT_DATA: 'REQUEST_CURRENT_DATA',
    REFRESH_SEARCH: 'REFRESH_SEARCH',
    CLEAR_CACHE: 'CLEAR_CACHE',

    // Internal
    CACHE_UPDATED: 'CACHE_UPDATED',
    RATE_LIMIT_WARNING: 'RATE_LIMIT_WARNING'
};

/**
 * Create a standardized message object
 * @param {string} type - Message type from MESSAGE_TYPES
 * @param {Object} payload - Message payload data
 * @returns {Object} Formatted message object
 */
export function createMessage(type, payload = {}) {
    return {
        type,
        payload,
        timestamp: Date.now()
    };
}

/**
 * Create a response object for message handlers
 * @param {boolean} success - Whether the operation was successful
 * @param {Object} data - Response data (if success)
 * @param {string} error - Error message (if failure)
 * @returns {Object} Formatted response object
 */
export function createResponse(success, data = null, error = null) {
    return {
        success,
        data,
        error,
        timestamp: Date.now()
    };
}
