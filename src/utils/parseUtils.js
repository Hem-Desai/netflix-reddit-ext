/**
 * Parsing utilities for Netflix episode information
 */

/**
 * Parse Netflix show information from title text
 * Handles various Netflix title formats:
 * - "Show Name: Season X, Episode Y - Episode Title"
 * - "Show Name: Season X: Episode Y"
 * - "Show Name S1:E4"
 * 
 * @param {string} titleText - Raw title text from Netflix DOM
 * @returns {Object|null} Parsed show info or null if parsing fails
 */
export function parseNetflixShowInfo(titleText) {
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

    // Pattern 4: Just show name with season/episode numbers anywhere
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

    // Pattern 5: Movie detection (no season/episode)
    // Check if it's likely a movie (contains year or duration)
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

/**
 * Format episode info for display
 * @param {Object} showInfo - Parsed show info object
 * @returns {string} Formatted display string
 */
export function formatEpisodeForDisplay(showInfo) {
    if (!showInfo) return 'Unknown Content';

    if (showInfo.isMovie) {
        return showInfo.year
            ? `${showInfo.show} (${showInfo.year})`
            : showInfo.show;
    }

    const seasonEp = `S${String(showInfo.season).padStart(2, '0')}E${String(showInfo.episode).padStart(2, '0')}`;
    const title = showInfo.episodeTitle ? ` - ${showInfo.episodeTitle}` : '';

    return `${showInfo.show} ${seasonEp}${title}`;
}

/**
 * Generate a unique cache key for show info
 * @param {Object} showInfo - Parsed show info object
 * @returns {string} Cache key
 */
export function generateCacheKey(showInfo) {
    if (!showInfo) return null;

    if (showInfo.isMovie) {
        return `movie:${showInfo.show.toLowerCase().replace(/\s+/g, '-')}`;
    }

    const normalizedShow = showInfo.show.toLowerCase().replace(/\s+/g, '-');
    return `show:${normalizedShow}:s${showInfo.season}e${showInfo.episode}`;
}

/**
 * Check if two show info objects represent the same content
 * @param {Object} info1 - First show info
 * @param {Object} info2 - Second show info
 * @returns {boolean} True if same content
 */
export function isSameContent(info1, info2) {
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
