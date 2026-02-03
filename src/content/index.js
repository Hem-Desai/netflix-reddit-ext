/**
 * Content Script - Entry Point
 * Runs on streaming service pages, detects shows/episodes and communicates with service worker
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

    const TIMING = {
        DETECTION_DEBOUNCE_MS: 2000,
        OBSERVER_THROTTLE_MS: 500
    };

    // ============================================
    // STREAMING SERVICE CONFIGURATIONS
    // ============================================

    const STREAMING_SERVICES = {
        netflix: {
            id: 'netflix',
            name: 'Netflix',
            color: '#e50914',
            hostPatterns: ['netflix.com'],
            watchPathPatterns: [/\/watch\//],
            selectors: {
                title: '[data-uia="video-title"]',
                titleAlt: 'h1[data-uia="playerTitle"]',
                episodeInfo: '[data-uia="episode-title"]',
                container: '.watch-video--player-view',
                video: 'video'
            },
            documentTitlePattern: /^(?:Watch\s+)?(.+?)(?:\s*[-|]\s*Netflix)?$/i,
            subreddits: ['netflix', 'NetflixBestOf', 'television']
        },
        disneyplus: {
            id: 'disneyplus',
            name: 'Disney+',
            color: '#0063e5',
            hostPatterns: ['disneyplus.com'],
            watchPathPatterns: [/\/video\//, /\/play\//],
            selectors: {
                title: '[data-testid="title-field"]',
                titleAlt: '.title-field span',
                episodeInfo: '[data-testid="subtitle-field"]',
                container: '.btm-media-overlays-container',
                video: 'video'
            },
            documentTitlePattern: /^(.+?)(?:\s*[-|]\s*Disney\+)?$/i,
            subreddits: ['DisneyPlus', 'MarvelStudios', 'StarWars', 'television']
        },
        primevideo: {
            id: 'primevideo',
            name: 'Prime Video',
            color: '#00a8e1',
            hostPatterns: ['primevideo.com', 'amazon.com/gp/video'],
            watchPathPatterns: [/\/detail\//, /\/watch\//, /\/gp\/video\/detail/],
            selectors: {
                title: '[data-automation-id="title"]',
                titleAlt: '.atvwebplayersdk-title-text',
                episodeInfo: '.atvwebplayersdk-subtitle-text',
                container: '.webPlayerSDKContainer',
                video: 'video'
            },
            documentTitlePattern: /^(?:Watch\s+)?(.+?)(?:\s*[-|]\s*Prime Video)?$/i,
            subreddits: ['PrimeVideo', 'AmazonPrimeVideo', 'television']
        },
        max: {
            id: 'max',
            name: 'Max',
            color: '#002be7',
            hostPatterns: ['max.com', 'play.max.com'],
            watchPathPatterns: [/\/video\//, /\/player\//, /\/watch\//],
            selectors: {
                title: '[data-testid="player-ux-title"]',
                titleAlt: '.player-title',
                episodeInfo: '[data-testid="player-ux-subtitle"]',
                container: '.default-player',
                video: 'video'
            },
            documentTitlePattern: /^(.+?)(?:\s*[-|]\s*Max)?$/i,
            subreddits: ['HBOMAX', 'HBOMax', 'television']
        },
        hulu: {
            id: 'hulu',
            name: 'Hulu',
            color: '#1ce783',
            hostPatterns: ['hulu.com'],
            watchPathPatterns: [/\/watch\//, /\/series\//, /\/movie\//],
            selectors: {
                title: '.MetadataArea__title',
                titleAlt: '[data-testid="metadata-title"]',
                episodeInfo: '.MetadataArea__subtitle',
                container: '.Player__container',
                video: 'video'
            },
            documentTitlePattern: /^(?:Watch\s+)?(.+?)(?:\s*[-|]\s*Hulu)?$/i,
            subreddits: ['Hulu', 'television']
        },
        appletv: {
            id: 'appletv',
            name: 'Apple TV+',
            color: '#000000',
            hostPatterns: ['tv.apple.com'],
            watchPathPatterns: [/\/episode\//, /\/movie\//, /\/show\//],
            selectors: {
                title: '.video-title',
                titleAlt: '[data-testid="video-title"]',
                episodeInfo: '.video-subtitle',
                container: '.video-player-container',
                video: 'video'
            },
            documentTitlePattern: /^(.+?)(?:\s*[-|]\s*Apple TV\+?)?$/i,
            subreddits: ['AppleTVPlus', 'tvPlus', 'television']
        },
        paramount: {
            id: 'paramount',
            name: 'Paramount+',
            color: '#0064ff',
            hostPatterns: ['paramountplus.com'],
            watchPathPatterns: [/\/video\//, /\/movies\//, /\/shows\//],
            selectors: {
                title: '.player-title',
                titleAlt: '[data-testid="player-title"]',
                episodeInfo: '.player-subtitle',
                container: '.video-player',
                video: 'video'
            },
            documentTitlePattern: /^(.+?)(?:\s*[-|]\s*Paramount\+)?$/i,
            subreddits: ['ParamountPlus', 'startrek', 'television']
        },
        peacock: {
            id: 'peacock',
            name: 'Peacock',
            color: '#000000',
            hostPatterns: ['peacocktv.com'],
            watchPathPatterns: [/\/watch\//, /\/player\//],
            selectors: {
                title: '.video-player-title',
                titleAlt: '[data-testid="title"]',
                episodeInfo: '.video-player-subtitle',
                container: '.player-container',
                video: 'video'
            },
            documentTitlePattern: /^(.+?)(?:\s*[-|]\s*Peacock)?$/i,
            subreddits: ['peacock', 'television']
        }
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

    function parseShowInfo(titleText) {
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
        const pattern4 = /^(.+?)(?:\s*[-–:]?\s*)(?:Season|S)\s*(\d+)[\s,]*(?:Episode|Ep\.?|E)\s*(\d+)/i;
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
    // STREAMING DETECTOR
    // ============================================

    const streamingDetector = {
        lastDetectedInfo: null,
        currentService: null,

        detectCurrentService() {
            const hostname = window.location.hostname;
            const fullUrl = window.location.href;

            for (const [key, service] of Object.entries(STREAMING_SERVICES)) {
                for (const pattern of service.hostPatterns) {
                    if (hostname.includes(pattern) || fullUrl.includes(pattern)) {
                        this.currentService = service;
                        return service;
                    }
                }
            }

            return null;
        },

        isWatchPage() {
            const service = this.currentService || this.detectCurrentService();
            if (!service) return false;

            const pathname = window.location.pathname;
            return service.watchPathPatterns.some(pattern => pattern.test(pathname));
        },

        findTitleElement() {
            const service = this.currentService || this.detectCurrentService();
            if (!service) return null;

            const selectors = [
                service.selectors.title,
                service.selectors.titleAlt,
                service.selectors.episodeInfo
            ].filter(Boolean);

            for (const selector of selectors) {
                try {
                    const element = document.querySelector(selector);
                    if (element && element.textContent?.trim()) {
                        return element;
                    }
                } catch (e) {
                    // Invalid selector, skip
                }
            }

            // Fallback selectors
            const fallbackSelectors = [
                '[data-uia="video-title"]',
                '.video-title',
                '.player-title',
                'h1[class*="title"]',
                '[class*="title-text"]'
            ];

            for (const selector of fallbackSelectors) {
                try {
                    const element = document.querySelector(selector);
                    if (element && element.textContent?.trim()) {
                        return element;
                    }
                } catch (e) {
                    // Invalid selector, skip
                }
            }

            return null;
        },

        extractFromDocumentTitle() {
            const service = this.currentService || this.detectCurrentService();
            const docTitle = document.title;

            if (service && service.documentTitlePattern) {
                const match = docTitle.match(service.documentTitlePattern);
                if (match) {
                    return parseShowInfo(match[1].trim());
                }
            }

            // Generic fallback
            const genericPattern = /^(?:Watch\s+)?(.+?)(?:\s*[-|–]\s*.+)?$/i;
            const match = docTitle.match(genericPattern);
            if (match) {
                return parseShowInfo(match[1].trim());
            }

            return null;
        },

        detectCurrentContent() {
            const service = this.detectCurrentService();

            if (!service) {
                console.log('[StreamingDetector] Not on a supported streaming service');
                return null;
            }

            console.log('[StreamingDetector] Detected service:', service.name);

            const titleElement = this.findTitleElement();

            if (!titleElement) {
                console.log('[StreamingDetector] No title element found, trying document title');
                const docInfo = this.extractFromDocumentTitle();
                if (docInfo) {
                    docInfo.service = service;
                    docInfo.serviceId = service.id;
                    docInfo.serviceName = service.name;
                }
                return docInfo;
            }

            const titleText = titleElement.textContent?.trim();

            if (!titleText) {
                console.log('[StreamingDetector] Empty title text');
                return null;
            }

            console.log('[StreamingDetector] Found title:', titleText);
            const showInfo = parseShowInfo(titleText);

            if (showInfo) {
                showInfo.service = service;
                showInfo.serviceId = service.id;
                showInfo.serviceName = service.name;
                console.log('[StreamingDetector] Parsed show info:', showInfo);
                return showInfo;
            }

            const fallbackInfo = this.extractFromDocumentTitle();
            if (fallbackInfo) {
                fallbackInfo.service = service;
                fallbackInfo.serviceId = service.id;
                fallbackInfo.serviceName = service.name;
            }
            return fallbackInfo;
        },

        hasInfoChanged(newInfo) {
            if (!this.lastDetectedInfo && newInfo) return true;
            if (this.lastDetectedInfo && !newInfo) return true;
            return !isSameContent(this.lastDetectedInfo, newInfo);
        },

        updateLastDetected(info) {
            this.lastDetectedInfo = info;
        },

        getPlayerContainerSelector() {
            const service = this.currentService || this.detectCurrentService();
            return service?.selectors?.container || null;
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
                attributeFilter: ['class', 'data-uia', 'data-testid']
            });

            this.isObserving = true;
            this.startUrlWatcher();
            console.log('[DOMObserver] Started observing');
        },

        isRelevantMutation(mutation) {
            const target = mutation.target;
            const containerSelector = streamingDetector.getPlayerContainerSelector();

            if (containerSelector && target.closest && target.closest(containerSelector)) {
                return true;
            }

            // Check for title-related elements
            const relevantPatterns = ['title', 'video', 'player', 'metadata'];
            const className = target.className?.toString?.() || '';
            const id = target.id || '';

            for (const pattern of relevantPatterns) {
                if (className.toLowerCase().includes(pattern) || id.toLowerCase().includes(pattern)) {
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

            const service = streamingDetector.detectCurrentService();
            if (!service) {
                console.log('[ContentScript] Not on a supported streaming service');
                return;
            }

            console.log('[ContentScript] Initializing on', service.name, '...');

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
                if (streamingDetector.isWatchPage()) {
                    console.log('[ContentScript] On watch page, detecting content...');
                    this.performDetection();
                } else {
                    console.log('[ContentScript] Not on watch page');
                }
            }, 1500);
        },

        handleDOMChange(changeType) {
            console.log('[ContentScript] DOM change detected:', changeType);

            if (changeType === 'navigation') {
                streamingDetector.reset();
                if (streamingDetector.isWatchPage()) {
                    this.debouncedDetect();
                }
            } else {
                if (streamingDetector.isWatchPage()) {
                    this.debouncedDetect();
                }
            }
        },

        async performDetection() {
            console.log('[ContentScript] Performing detection...');

            const detectedInfo = streamingDetector.detectCurrentContent();

            if (!detectedInfo) {
                console.log('[ContentScript] No content info detected');
                return;
            }

            if (!streamingDetector.hasInfoChanged(detectedInfo)) {
                console.log('[ContentScript] Same content, skipping notification');
                return;
            }

            streamingDetector.updateLastDetected(detectedInfo);

            console.log('[ContentScript] Sending to service worker:', detectedInfo);

            try {
                const response = await chrome.runtime.sendMessage(
                    createMessage(MESSAGE_TYPES.SHOW_DETECTED, {
                        showInfo: detectedInfo,
                        url: window.location.href,
                        serviceId: detectedInfo.serviceId,
                        serviceName: detectedInfo.serviceName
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
                    const currentInfo = streamingDetector.detectCurrentContent();
                    sendResponse({
                        success: true,
                        data: {
                            showInfo: currentInfo,
                            isWatchPage: streamingDetector.isWatchPage(),
                            serviceId: currentInfo?.serviceId,
                            serviceName: currentInfo?.serviceName
                        }
                    });
                    break;

                case MESSAGE_TYPES.REFRESH_SEARCH:
                    streamingDetector.reset();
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
