/**
 * DOM Observer
 * Watches for Netflix DOM changes to detect episode changes
 */

import { NETFLIX_SELECTORS, TIMING } from '../utils/constants.js';
import { throttle } from '../utils/helpers.js';

class DOMObserver {
    constructor() {
        this.observer = null;
        this.callback = null;
        this.isObserving = false;
        this.lastUrl = null;
    }

    /**
     * Start observing DOM changes
     * @param {Function} onChangeCallback - Callback when relevant changes detected
     */
    start(onChangeCallback) {
        if (this.isObserving) {
            console.log('[DOMObserver] Already observing');
            return;
        }

        this.callback = onChangeCallback;
        this.lastUrl = window.location.href;

        // Throttled handler to prevent excessive callbacks
        const throttledHandler = throttle(this.handleMutation.bind(this), TIMING.OBSERVER_THROTTLE_MS);

        this.observer = new MutationObserver((mutations) => {
            // Check if any mutation is relevant
            const isRelevant = mutations.some(mutation => this.isRelevantMutation(mutation));

            if (isRelevant) {
                throttledHandler();
            }
        });

        // Observe the body for changes
        this.observer.observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ['class', 'data-uia']
        });

        this.isObserving = true;
        console.log('[DOMObserver] Started observing');

        // Also listen for URL changes (SPA navigation)
        this.startUrlWatcher();
    }

    /**
     * Check if a mutation is relevant to episode detection
     * @param {MutationRecord} mutation - Mutation record
     * @returns {boolean} True if relevant
     */
    isRelevantMutation(mutation) {
        const target = mutation.target;

        // Check if mutation is in player area
        if (target.closest(NETFLIX_SELECTORS.PLAYER_CONTAINER)) {
            return true;
        }

        // Check if it's a title change
        const relevantSelectors = [
            NETFLIX_SELECTORS.PLAYER_TITLE,
            NETFLIX_SELECTORS.PLAYER_TITLE_ALT,
            NETFLIX_SELECTORS.EPISODE_INFO,
            '[data-uia="video-title"]'
        ];

        for (const selector of relevantSelectors) {
            if (target.matches?.(selector) || target.querySelector?.(selector)) {
                return true;
            }
        }

        // Check added nodes
        if (mutation.addedNodes.length > 0) {
            for (const node of mutation.addedNodes) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    for (const selector of relevantSelectors) {
                        if (node.matches?.(selector) || node.querySelector?.(selector)) {
                            return true;
                        }
                    }
                }
            }
        }

        return false;
    }

    /**
     * Handle mutation observation
     */
    handleMutation() {
        console.log('[DOMObserver] Relevant mutation detected');

        if (this.callback) {
            this.callback('mutation');
        }
    }

    /**
     * Start watching for URL changes
     */
    startUrlWatcher() {
        // Use navigation API if available
        if ('navigation' in window) {
            window.navigation.addEventListener('navigate', () => {
                this.handleUrlChange();
            });
        } else {
            // Fallback: poll for URL changes
            setInterval(() => {
                if (window.location.href !== this.lastUrl) {
                    this.lastUrl = window.location.href;
                    this.handleUrlChange();
                }
            }, 500);
        }

        // Also listen for popstate
        window.addEventListener('popstate', () => {
            this.handleUrlChange();
        });
    }

    /**
     * Handle URL change
     */
    handleUrlChange() {
        console.log('[DOMObserver] URL changed to:', window.location.href);
        this.lastUrl = window.location.href;

        if (this.callback) {
            this.callback('navigation');
        }
    }

    /**
     * Stop observing
     */
    stop() {
        if (this.observer) {
            this.observer.disconnect();
            this.observer = null;
        }

        this.isObserving = false;
        this.callback = null;
        console.log('[DOMObserver] Stopped observing');
    }

    /**
     * Check if currently observing
     * @returns {boolean} True if observing
     */
    isActive() {
        return this.isObserving;
    }
}

// Export singleton instance
const domObserver = new DOMObserver();

export default domObserver;
export { DOMObserver };
