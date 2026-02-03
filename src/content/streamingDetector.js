/**
 * Streaming Detector
 * Unified detector for extracting show/episode info from multiple streaming services
 */

(function () {
    'use strict';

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

        /**
         * Detect which streaming service we're on
         * @returns {Object|null} Service config or null
         */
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

        /**
         * Check if we're on a watch/playback page
         * @returns {boolean}
         */
        isWatchPage() {
            const service = this.currentService || this.detectCurrentService();
            if (!service) return false;

            const pathname = window.location.pathname;
            return service.watchPathPatterns.some(pattern => pattern.test(pathname));
        },

        /**
         * Find the title element using service-specific selectors
         * @returns {Element|null}
         */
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

            // Fallback: try common patterns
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

        /**
         * Extract info from document title as fallback
         * @returns {Object|null}
         */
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

        /**
         * Detect current episode/movie
         * @returns {Object|null}
         */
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

            // Fallback to document title
            const fallbackInfo = this.extractFromDocumentTitle();
            if (fallbackInfo) {
                fallbackInfo.service = service;
                fallbackInfo.serviceId = service.id;
                fallbackInfo.serviceName = service.name;
            }
            return fallbackInfo;
        },

        /**
         * Check if detected info has changed
         * @param {Object} newInfo
         * @returns {boolean}
         */
        hasInfoChanged(newInfo) {
            if (!this.lastDetectedInfo && newInfo) return true;
            if (this.lastDetectedInfo && !newInfo) return true;
            return !isSameContent(this.lastDetectedInfo, newInfo);
        },

        /**
         * Update last detected info
         * @param {Object} info
         */
        updateLastDetected(info) {
            this.lastDetectedInfo = info;
        },

        /**
         * Get player container selector for current service
         * @returns {string|null}
         */
        getPlayerContainerSelector() {
            const service = this.currentService || this.detectCurrentService();
            return service?.selectors?.container || null;
        },

        /**
         * Get relevant subreddits for current service
         * @returns {Array}
         */
        getServiceSubreddits() {
            const service = this.currentService || this.detectCurrentService();
            return service?.subreddits || ['television'];
        },

        /**
         * Reset detector state
         */
        reset() {
            this.lastDetectedInfo = null;
        },

        /**
         * Get current state
         */
        getState() {
            return {
                currentService: this.currentService,
                isWatchPage: this.isWatchPage(),
                lastDetected: this.lastDetectedInfo
            };
        }
    };

    // Export for use in content script
    window.streamingDetector = streamingDetector;
    window.STREAMING_SERVICES = STREAMING_SERVICES;
    window.parseShowInfo = parseShowInfo;
    window.isSameContent = isSameContent;

})();
