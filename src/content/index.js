/**
 * Content Script - Entry Point
 * Runs on Netflix.com pages, detects episodes and communicates with service worker
 * 
 * NOTE: Content scripts cannot use ES modules, so all dependencies are inlined here
 */

(function () {
    'use strict';

    // ============================================
    // CONSTANTS
    // ============================================

    const MESSAGE_TYPES = {
        SHOW_DETECTED: 'SHOW_DETECTED',
        EPISODE_CHANGED: 'EPISODE_CHANGED',
        REQUEST_CURRENT_DATA: 'REQUEST_CURRENT_DATA',
        REFRESH_SEARCH: 'REFRESH_SEARCH'
    };

    const NETFLIX_SELECTORS = {
        PLAYER_TITLE: '[data-uia="video-title"]',
        PLAYER_TITLE_ALT: 'h1[data-uia="playerTitle"]',
        EPISODE_INFO: '[data-uia="episode-title"]',
        VIDEO_ELEMENT: 'video',
        PLAYER_CONTAINER: '.watch-video--player-view'
    };

    const TIMING = {
        DETECTION_DEBOUNCE_MS: 2000,
        OBSERVER_THROTTLE_MS: 500
    };

    // ============================================
    // UTILITY FUNCTIONS
    // ============================================

    function debounce(fn, delay = 2000) {
        let timeoutId = null;

        return function (...args) {
            if (timeoutId) {
                clearTimeout(timeoutId);
            }

            timeoutId = setTimeout(() => {
                fn.apply(this, args);
                timeoutId = null;
            }, delay);
        };
    }

    function throttle(fn, interval = 500) {
        let lastCallTime = 0;
        let timeoutId = null;

        return function (...args) {
            const now = Date.now();
            const timeSinceLastCall = now - lastCallTime;

            if (timeSinceLastCall >= interval) {
                lastCallTime = now;
                fn.apply(this, args);
            } else if (!timeoutId) {
                timeoutId = setTimeout(() => {
                    lastCallTime = Date.now();
                    fn.apply(this, args);
                    timeoutId = null;
                }, interval - timeSinceLastCall);
            }
        };
    }

    function createMessage(type, payload = {}) {
        return {
            type,
            payload,
            timestamp: Date.now()
        };
    }

    // ============================================
    // PARSING UTILITIES
    // ============================================

    function parseNetflixShowInfo(titleText) {
        if (!titleText || typeof titleText !== 'string') {
            return null;
        }

        const cleanedTitle = titleText.trim();

        // Pattern 1: "Show Name: Season X, Episode Y - Episode Title"
        const pattern1 = /^(.+?):\s*Season\s*(\d+),\s*Episode\s*(\d+)(?:\s*[-–]\s*(.+))?$/i;
        const match1 = cleanedTitle.match(pattern1);
        if (match1) {
            return {
                show: match1[1].trim(),
                season: parseInt(match1[2], 10),
                episode: parseInt(match1[3], 10),
                episodeTitle: match1[4]?.trim() || null,
                raw: cleanedTitle,
                format: 'standard'
            };
        }

        // Pattern 2: "Show Name: Season X: Episode Y"
        const pattern2 = /^(.+?):\s*Season\s*(\d+):\s*Episode\s*(\d+)(?:\s*[-–]\s*(.+))?$/i;
        const match2 = cleanedTitle.match(pattern2);
        if (match2) {
            return {
                show: match2[1].trim(),
                season: parseInt(match2[2], 10),
                episode: parseInt(match2[3], 10),
                episodeTitle: match2[4]?.trim() || null,
                raw: cleanedTitle,
                format: 'colon'
            };
        }

        // Pattern 3: "Show Name S01E04" or "Show Name S1:E4"
        const pattern3 = /^(.+?)\s*[Ss](\d+)[:.]?[Ee](\d+)(?:\s*[-–]\s*(.+))?$/;
        const match3 = cleanedTitle.match(pattern3);
        if (match3) {
            return {
                show: match3[1].trim(),
                season: parseInt(match3[2], 10),
                episode: parseInt(match3[3], 10),
                episodeTitle: match3[4]?.trim() || null,
                raw: cleanedTitle,
                format: 'compact'
            };
        }

        // Pattern 4: Flexible matching
        const pattern4 = /^(.+?)(?:\s*[-–:]\s*)?(?:Season|S)\s*(\d+)[\s,]*(?:Episode|Ep\.?|E)\s*(\d+)/i;
        const match4 = cleanedTitle.match(pattern4);
        if (match4) {
            return {
                show: match4[1].trim(),
                season: parseInt(match4[2], 10),
                episode: parseInt(match4[3], 10),
                episodeTitle: null,
                raw: cleanedTitle,
                format: 'flexible'
            };
        }

        // Pattern 5: Movie detection
        const moviePattern = /^(.+?)(?:\s*\((\d{4})\))?$/;
        const movieMatch = cleanedTitle.match(moviePattern);
        if (movieMatch && !cleanedTitle.match(/season|episode|s\d+e\d+/i)) {
            return {
                show: movieMatch[1].trim(),
                year: movieMatch[2] ? parseInt(movieMatch[2], 10) : null,
                isMovie: true,
                raw: cleanedTitle,
                format: 'movie'
            };
        }

        return null;
    }

    function isSameContent(info1, info2) {
        if (!info1 || !info2) return false;

        if (info1.isMovie && info2.isMovie) {
            return info1.show.toLowerCase() === info2.show.toLowerCase();
        }

        if (!info1.isMovie && !info2.isMovie) {
            return (
                info1.show.toLowerCase() === info2.show.toLowerCase() &&
                info1.season === info2.season &&
                info1.episode === info2.episode
            );
        }

        return false;
    }

    // ============================================
    // NETFLIX DETECTOR
    // ============================================

    const netflixDetector = {
        lastDetectedInfo: null,

        detectCurrentEpisode() {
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
            const showInfo = parseNetflixShowInfo(titleText);

            if (showInfo) {
                console.log('[NetflixDetector] Parsed show info:', showInfo);
                return showInfo;
            }

            return this.extractFromDocumentTitle();
        },

        findTitleElement() {
            const selectors = [
                NETFLIX_SELECTORS.PLAYER_TITLE,
                NETFLIX_SELECTORS.PLAYER_TITLE_ALT,
                '[data-uia="video-title"]',
                '.watch-title',
                '.ellipsize-text h4',
                '.previewModal--player-title'
            ];

            for (const selector of selectors) {
                const element = document.querySelector(selector);
                if (element && element.textContent?.trim()) {
                    return element;
                }
            }

            return null;
        },

        extractFromDocumentTitle() {
            const docTitle = document.title;
            const netflixPattern = /^(?:Watch\s+)?(.+?)(?:\s*[-|]\s*Netflix)?$/i;
            const match = docTitle.match(netflixPattern);

            if (match) {
                return parseNetflixShowInfo(match[1].trim());
            }

            return null;
        },

        isWatchPage() {
            return window.location.pathname.startsWith('/watch/');
        },

        getVideoId() {
            const match = window.location.pathname.match(/\/watch\/(\d+)/);
            return match ? match[1] : null;
        },

        hasInfoChanged(newInfo) {
            if (!this.lastDetectedInfo && newInfo) return true;
            if (this.lastDetectedInfo && !newInfo) return true;
            return !isSameContent(this.lastDetectedInfo, newInfo);
        },

        updateLastDetected(info) {
            this.lastDetectedInfo = info;
        },

        reset() {
            this.lastDetectedInfo = null;
        }
    };

    // ============================================
    // DOM OBSERVER
    // ============================================

    const domObserver = {
        observer: null,
        callback: null,
        isObserving: false,
        lastUrl: null,

        start(onChangeCallback) {
            if (this.isObserving) {
                return;
            }

            this.callback = onChangeCallback;
            this.lastUrl = window.location.href;

            const throttledHandler = throttle(this.handleMutation.bind(this), TIMING.OBSERVER_THROTTLE_MS);

            this.observer = new MutationObserver((mutations) => {
                const isRelevant = mutations.some(mutation => this.isRelevantMutation(mutation));
                if (isRelevant) {
                    throttledHandler();
                }
            });

            this.observer.observe(document.body, {
                childList: true,
                subtree: true,
                characterData: true,
                attributes: true,
                attributeFilter: ['class', 'data-uia']
            });

            this.isObserving = true;
            this.startUrlWatcher();
            console.log('[DOMObserver] Started observing');
        },

        isRelevantMutation(mutation) {
            const target = mutation.target;

            if (target.closest && target.closest(NETFLIX_SELECTORS.PLAYER_CONTAINER)) {
                return true;
            }

            const relevantSelectors = [
                NETFLIX_SELECTORS.PLAYER_TITLE,
                NETFLIX_SELECTORS.PLAYER_TITLE_ALT,
                '[data-uia="video-title"]'
            ];

            for (const selector of relevantSelectors) {
                if (target.matches?.(selector) || target.querySelector?.(selector)) {
                    return true;
                }
            }

            return false;
        },

        handleMutation() {
            console.log('[DOMObserver] Relevant mutation detected');
            if (this.callback) {
                this.callback('mutation');
            }
        },

        startUrlWatcher() {
            setInterval(() => {
                if (window.location.href !== this.lastUrl) {
                    this.lastUrl = window.location.href;
                    this.handleUrlChange();
                }
            }, 500);

            window.addEventListener('popstate', () => {
                this.handleUrlChange();
            });
        },

        handleUrlChange() {
            console.log('[DOMObserver] URL changed to:', window.location.href);
            this.lastUrl = window.location.href;
            if (this.callback) {
                this.callback('navigation');
            }
        }
    };

    // ============================================
    // MAIN CONTENT SCRIPT
    // ============================================

    const contentScript = {
        isInitialized: false,
        debouncedDetect: null,

        init() {
            if (this.isInitialized) {
                console.log('[ContentScript] Already initialized');
                return;
            }

            console.log('[ContentScript] Initializing on Netflix...');

            this.debouncedDetect = debounce(
                this.performDetection.bind(this),
                TIMING.DETECTION_DEBOUNCE_MS
            );

            domObserver.start(this.handleDOMChange.bind(this));
            this.performInitialDetection();
            chrome.runtime.onMessage.addListener(this.handleMessage.bind(this));

            this.isInitialized = true;
            console.log('[ContentScript] Initialization complete');
        },

        performInitialDetection() {
            setTimeout(() => {
                if (netflixDetector.isWatchPage()) {
                    console.log('[ContentScript] On watch page, detecting episode...');
                    this.performDetection();
                } else {
                    console.log('[ContentScript] Not on watch page');
                }
            }, 1500);
        },

        handleDOMChange(changeType) {
            console.log('[ContentScript] DOM change detected:', changeType);

            if (changeType === 'navigation') {
                netflixDetector.reset();
                if (netflixDetector.isWatchPage()) {
                    this.debouncedDetect();
                }
            } else {
                if (netflixDetector.isWatchPage()) {
                    this.debouncedDetect();
                }
            }
        },

        async performDetection() {
            console.log('[ContentScript] Performing detection...');

            const detectedInfo = netflixDetector.detectCurrentEpisode();

            if (!detectedInfo) {
                console.log('[ContentScript] No episode info detected');
                return;
            }

            if (!netflixDetector.hasInfoChanged(detectedInfo)) {
                console.log('[ContentScript] Same episode, skipping notification');
                return;
            }

            netflixDetector.updateLastDetected(detectedInfo);

            console.log('[ContentScript] Sending to service worker:', detectedInfo);

            try {
                const response = await chrome.runtime.sendMessage(
                    createMessage(MESSAGE_TYPES.SHOW_DETECTED, {
                        showInfo: detectedInfo,
                        videoId: netflixDetector.getVideoId(),
                        url: window.location.href
                    })
                );

                if (response?.success) {
                    console.log('[ContentScript] Service worker acknowledged:', response.data);
                } else {
                    console.error('[ContentScript] Service worker error:', response?.error);
                }
            } catch (error) {
                console.error('[ContentScript] Failed to send message:', error);
            }
        },

        handleMessage(message, sender, sendResponse) {
            console.log('[ContentScript] Received message:', message.type);

            switch (message.type) {
                case MESSAGE_TYPES.REQUEST_CURRENT_DATA:
                    const currentInfo = netflixDetector.detectCurrentEpisode();
                    sendResponse({
                        success: true,
                        data: {
                            showInfo: currentInfo,
                            isWatchPage: netflixDetector.isWatchPage()
                        }
                    });
                    break;

                case MESSAGE_TYPES.REFRESH_SEARCH:
                    netflixDetector.reset();
                    this.performDetection();
                    sendResponse({ success: true });
                    break;

                default:
                    sendResponse({ success: false, error: 'Unknown message type' });
            }

            return true;
        }
    };

    // Initialize
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => contentScript.init());
    } else {
        contentScript.init();
    }

})();
