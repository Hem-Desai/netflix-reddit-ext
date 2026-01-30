/**
 * Netflix Detector
 * Extracts show/episode information from Netflix player page
 */

import { NETFLIX_SELECTORS } from '../utils/constants.js';
import { parseNetflixShowInfo, isSameContent } from '../utils/parseUtils.js';

class NetflixDetector {
    constructor() {
        this.lastDetectedInfo = null;
        this.detectionAttempts = 0;
        this.maxAttempts = 5;
    }

    /**
     * Attempt to detect current episode from Netflix DOM
     * @returns {Object|null} Detected show info or null
     */
    detectCurrentEpisode() {
        // Try multiple selectors for title
        const titleElement = this.findTitleElement();

        if (!titleElement) {
            console.log('[NetflixDetector] No title element found');
            return null;
        }

        const titleText = titleElement.textContent?.trim();

        if (!titleText) {
            console.log('[NetflixDetector] Empty title text');
            return null;
        }

        console.log('[NetflixDetector] Found title:', titleText);

        // Parse the title
        const showInfo = parseNetflixShowInfo(titleText);

        if (showInfo) {
            console.log('[NetflixDetector] Parsed show info:', showInfo);
            return showInfo;
        }

        // Fallback: Try to extract from document title
        return this.extractFromDocumentTitle();
    }

    /**
     * Find the title element using multiple selectors
     * @returns {Element|null} Title element or null
     */
    findTitleElement() {
        const selectors = [
            NETFLIX_SELECTORS.PLAYER_TITLE,
            NETFLIX_SELECTORS.PLAYER_TITLE_ALT,
            '[data-uia="video-title"]',
            '.watch-title',
            '.ellipsize-text h4',
            '.previewModal--player-title',
            '.title-card-title-text'
        ];

        for (const selector of selectors) {
            const element = document.querySelector(selector);
            if (element && element.textContent?.trim()) {
                return element;
            }
        }

        return null;
    }

    /**
     * Extract info from document title as fallback
     * @returns {Object|null} Parsed info or null
     */
    extractFromDocumentTitle() {
        const docTitle = document.title;

        // Netflix document titles often follow pattern:
        // "Watch Show Name | Netflix"
        // "Show Name: Season X, Episode Y | Netflix"

        const netflixPattern = /^(?:Watch\s+)?(.+?)(?:\s*[-|]\s*Netflix)?$/i;
        const match = docTitle.match(netflixPattern);

        if (match) {
            const titlePart = match[1].trim();
            return parseNetflixShowInfo(titlePart);
        }

        return null;
    }

    /**
     * Check if we're on a Netflix watch page
     * @returns {boolean} True if on watch page
     */
    isWatchPage() {
        return window.location.pathname.startsWith('/watch/');
    }

    /**
     * Get the Netflix video ID from URL
     * @returns {string|null} Video ID or null
     */
    getVideoId() {
        const match = window.location.pathname.match(/\/watch\/(\d+)/);
        return match ? match[1] : null;
    }

    /**
     * Check if video is currently playing
     * @returns {boolean} True if video is playing
     */
    isVideoPlaying() {
        const video = document.querySelector(NETFLIX_SELECTORS.VIDEO_ELEMENT);
        return video && !video.paused && !video.ended && video.readyState > 2;
    }

    /**
     * Check if detected info has changed
     * @param {Object} newInfo - Newly detected info
     * @returns {boolean} True if info has changed
     */
    hasInfoChanged(newInfo) {
        if (!this.lastDetectedInfo && newInfo) return true;
        if (this.lastDetectedInfo && !newInfo) return true;

        return !isSameContent(this.lastDetectedInfo, newInfo);
    }

    /**
     * Update last detected info
     * @param {Object} info - New info to store
     */
    updateLastDetected(info) {
        this.lastDetectedInfo = info;
        this.detectionAttempts = 0;
    }

    /**
     * Get current detection state
     * @returns {Object} Current state
     */
    getState() {
        return {
            isWatchPage: this.isWatchPage(),
            videoId: this.getVideoId(),
            isPlaying: this.isVideoPlaying(),
            lastDetected: this.lastDetectedInfo,
            detectionAttempts: this.detectionAttempts
        };
    }

    /**
     * Reset detector state
     */
    reset() {
        this.lastDetectedInfo = null;
        this.detectionAttempts = 0;
    }
}

// Export singleton instance
const netflixDetector = new NetflixDetector();

export default netflixDetector;
export { NetflixDetector };
