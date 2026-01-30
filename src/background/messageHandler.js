/**
 * Message Handler
 * Handles all incoming messages from content scripts and popup
 */

import { MESSAGE_TYPES, createResponse } from '../utils/messageTypes.js';
import { EXTENSION_STATUS } from '../utils/constants.js';
import redditClient from '../services/redditClient.js';
import cacheManager from '../services/cacheManager.js';
import storageManager from './storageManager.js';

class MessageHandler {
    constructor() {
        this.currentStatus = EXTENSION_STATUS.IDLE;
    }

    /**
     * Initialize message listener
     */
    init() {
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
            this.handleMessage(message, sender, sendResponse);
            return true; // Keep channel open for async
        });

        console.log('[MessageHandler] Initialized');
    }

    /**
     * Route message to appropriate handler
     * @param {Object} message - Incoming message
     * @param {Object} sender - Message sender
     * @param {Function} sendResponse - Response callback
     */
    async handleMessage(message, sender, sendResponse) {
        console.log('[MessageHandler] Received:', message.type, 'from:', sender.tab?.id || 'popup');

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
                    response = createResponse(false, null, `Unknown message type: ${message.type}`);
            }

            sendResponse(response);
        } catch (error) {
            console.error('[MessageHandler] Error handling message:', error);
            sendResponse(createResponse(false, null, error.message));
        }
    }

    /**
     * Handle show detected from content script
     * @param {Object} payload - Message payload with showInfo
     * @returns {Object} Response
     */
    async handleShowDetected(payload) {
        const { showInfo, videoId, url } = payload;

        console.log('[MessageHandler] Show detected:', showInfo);

        // Update status
        this.updateStatus(EXTENSION_STATUS.SEARCHING);

        // Store current show info
        await storageManager.setCurrentShow({
            ...showInfo,
            videoId,
            url,
            detectedAt: Date.now()
        });

        // Search Reddit
        try {
            const result = await redditClient.searchDiscussions(showInfo);

            if (result.success) {
                // Store threads
                await storageManager.setRedditThreads(result.data);

                this.updateStatus(
                    result.data.length > 0
                        ? EXTENSION_STATUS.SUCCESS
                        : EXTENSION_STATUS.NO_RESULTS
                );

                // Notify popup if open
                this.notifyPopup(MESSAGE_TYPES.REDDIT_RESULTS, {
                    showInfo,
                    threads: result.data,
                    fromCache: result.fromCache
                });

                return createResponse(true, {
                    threadCount: result.data.length,
                    fromCache: result.fromCache
                });
            } else if (result.rateLimited) {
                this.updateStatus(EXTENSION_STATUS.RATE_LIMITED);

                return createResponse(false, {
                    rateLimited: true,
                    resetInMs: result.resetInMs
                }, result.error);
            } else {
                this.updateStatus(EXTENSION_STATUS.ERROR);
                return createResponse(false, null, result.error);
            }
        } catch (error) {
            this.updateStatus(EXTENSION_STATUS.ERROR);
            return createResponse(false, null, error.message);
        }
    }

    /**
     * Handle request for current data from popup
     * @returns {Object} Current extension state
     */
    async handleRequestCurrentData() {
        const state = await storageManager.getExtensionState();
        const cacheStats = cacheManager.getStats();

        return createResponse(true, {
            ...state,
            status: this.currentStatus,
            cacheStats
        });
    }

    /**
     * Handle refresh search request
     * @param {Object} payload - Optional force refresh options
     * @returns {Object} Response
     */
    async handleRefreshSearch(payload = {}) {
        const currentShow = await storageManager.getCurrentShow();

        if (!currentShow) {
            return createResponse(false, null, 'No show currently detected');
        }

        // Force refresh by bypassing cache
        const result = await redditClient.searchDiscussions(currentShow, {
            forceRefresh: true,
            ...payload
        });

        if (result.success) {
            await storageManager.setRedditThreads(result.data);

            this.notifyPopup(MESSAGE_TYPES.REDDIT_RESULTS, {
                showInfo: currentShow,
                threads: result.data,
                fromCache: false
            });

            return createResponse(true, {
                threadCount: result.data.length
            });
        }

        return createResponse(false, null, result.error);
    }

    /**
     * Handle cache clear request
     * @returns {Object} Response
     */
    async handleClearCache() {
        await cacheManager.clear();
        return createResponse(true, { message: 'Cache cleared' });
    }

    /**
     * Update extension status
     * @param {string} status - New status
     */
    updateStatus(status) {
        this.currentStatus = status;

        // Update badge based on status
        this.updateBadge(status);
    }

    /**
     * Update extension badge
     * @param {string} status - Current status
     */
    updateBadge(status) {
        const badgeConfig = {
            [EXTENSION_STATUS.SEARCHING]: { text: '...', color: '#3498db' },
            [EXTENSION_STATUS.SUCCESS]: { text: '✓', color: '#2ecc71' },
            [EXTENSION_STATUS.NO_RESULTS]: { text: '0', color: '#95a5a6' },
            [EXTENSION_STATUS.ERROR]: { text: '!', color: '#e74c3c' },
            [EXTENSION_STATUS.RATE_LIMITED]: { text: '⏳', color: '#f39c12' },
            [EXTENSION_STATUS.IDLE]: { text: '', color: '#141414' }
        };

        const config = badgeConfig[status] || badgeConfig[EXTENSION_STATUS.IDLE];

        chrome.action.setBadgeText({ text: config.text });
        chrome.action.setBadgeBackgroundColor({ color: config.color });
    }

    /**
     * Notify popup of updates
     * @param {string} type - Message type
     * @param {Object} payload - Message payload
     */
    notifyPopup(type, payload) {
        chrome.runtime.sendMessage({ type, payload }).catch(() => {
            // Popup not open, ignore error
        });
    }
}

// Export singleton instance
const messageHandler = new MessageHandler();

export default messageHandler;
export { MessageHandler };
