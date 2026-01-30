# Netflix Reddit Discussion Extension
## Comprehensive Development Guide

---

## Executive Summary

This document outlines the complete architecture and implementation strategy for a Chrome extension that detects the Netflix episode a user is currently watching and displays live Reddit discussions about that episode in a popup interface.

**Project Complexity:** Medium-High  
**Estimated Development Time:** 2-3 weeks (MVP)  
**Skill Requirements:** JavaScript, Chrome Extension APIs, RESTful API integration

---

## 1. Project Overview

### 1.1 Core Functionality

The extension will:
1. **Detect Current Playback:** Extract show title, season, and episode number from the active Netflix video
2. **Search Reddit:** Query Reddit for relevant episode discussion threads
3. **Display Results:** Show matching threads in a popup with direct links
4. **Auto-Trigger:** Activate the popup automatically when a Netflix episode is detected

### 1.2 User Experience Flow

```
User starts Netflix episode
    ↓
Extension detects video title/episode
    ↓
Extension searches Reddit for "[Show] S#E# discussion"
    ↓
Popup displays matching threads with upvotes/comments count
    ↓
User clicks link → Opens Reddit thread in new tab
```

---

## 2. Technical Architecture

### 2.1 Technology Stack

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| **Runtime** | Manifest V3 | Chrome's current standard (required for 2024+) |
| **Frontend** | HTML/CSS/JS | Native Chrome extension UI |
| **Backend Logic** | JavaScript Service Worker | Handles background tasks without blocking |
| **Storage** | chrome.storage.local | Persistent state across service worker restarts |
| **APIs** | Reddit API (unofficial), Pushshift (optional) | Access to Reddit data |
| **Communication** | chrome.runtime.sendMessage() | Inter-component messaging |
| **Content Detection** | DOM parsing + video metadata | Extract Netflix show info |

### 2.2 Architecture Diagram

```
┌─────────────────────────────────────────────┐
│         Netflix.com (Content Page)          │
│  ┌──────────────────────────────────────┐   │
│  │  Content Script (content.js)         │   │
│  │  - Monitors video playback           │   │
│  │  - Extracts show/episode metadata    │   │
│  │  - Sends data to service worker      │   │
│  └──────────────────────────────────────┘   │
└─────────────────────────────────────────────┘
                     ↓ (sendMessage)
┌─────────────────────────────────────────────┐
│    Service Worker (background.js)           │
│  ┌──────────────────────────────────────┐   │
│  │  - Listens for content script events │   │
│  │  - Queries Reddit API                │   │
│  │  - Stores results in chrome.storage  │   │
│  │  - Manages popup data                │   │
│  └──────────────────────────────────────┘   │
└─────────────────────────────────────────────┘
                     ↓ (storage update)
┌─────────────────────────────────────────────┐
│      Popup UI (popup.html/popup.js)         │
│  ┌──────────────────────────────────────┐   │
│  │  - Displays Reddit threads           │   │
│  │  - Shows episode info                │   │
│  │  - Link handling                     │   │
│  └──────────────────────────────────────┘   │
└─────────────────────────────────────────────┘
```

### 2.3 Component Breakdown

#### **Content Script (content.js)**
- **Responsibility:** Runs on netflix.com, interacts with the page DOM
- **Key Tasks:**
  - Monitor for video playback start/change
  - Extract show title, season, episode number
  - Detect when user is watching
  - Send data to service worker via `chrome.runtime.sendMessage()`

#### **Service Worker (background.js)**
- **Responsibility:** Central logic hub, handles API calls
- **Key Tasks:**
  - Listen for messages from content scripts
  - Query Reddit API for discussions
  - Cache results to reduce API calls
  - Manage rate limiting
  - Handle errors gracefully

#### **Popup Interface (popup.html/js)**
- **Responsibility:** User-facing UI
- **Key Tasks:**
  - Display search results
  - Show episode information
  - Handle link clicks
  - Refresh/retry functionality

#### **Manifest File (manifest.json)**
- **Configuration:** Permissions, scripts, icons
- **Critical Permissions:**
  - `https://www.netflix.com/*` - Access Netflix
  - `https://www.reddit.com/*` - Access Reddit
  - `https://oauth.reddit.com/*` - Reddit API
  - `activeTab` - Detect active tab
  - `scripting` - Inject content scripts
  - `storage` - Persist data

---

## 3. Core Implementation Strategy

### 3.1 Netflix Episode Detection

#### Challenge: Netflix Doesn't Expose Episode Data Directly

Netflix uses encrypted video streams and doesn't provide episode metadata in the DOM. Solution: Multi-layered approach.

#### Detection Methods (in priority order):

**Method 1: Extract from URL + Page Title**
```javascript
// Netflix URLs follow pattern: /watch/{video-id}
// Extract video ID from: window.location.href
// Example: https://www.netflix.com/watch/81093611

// Extract show/episode from <h1> or page title
const showInfo = document.querySelector('h1[data-uia="playerTitle"]')?.textContent;
// Returns: "Breaking Bad: Season 5, Episode 14 - Ozymandias"
```

**Method 2: Query Netflix API (if accessible)**
```javascript
// Netflix loads metadata via GraphQL queries
// Monitor network requests for show details
// Extract from response payloads
```

**Method 3: Metadata from Browser Events**
```javascript
// Listen to video element events
// Use currentTime + duration to infer progress
// Cross-reference with Netflix catalog
```

#### Recommended Approach:
Combine **Method 1 (title parsing)** with **Method 2 (network monitoring)** for robustness.

```javascript
// Parse show title in format: "Show Name: Season X, Episode Y - Episode Title"
function parseNetflixShowInfo(titleText) {
  const regex = /^(.+?):\s*Season\s*(\d+),\s*Episode\s*(\d+)\s*-\s*(.+)$/;
  const match = titleText.match(regex);
  
  if (match) {
    return {
      show: match[1].trim(),
      season: parseInt(match[2]),
      episode: parseInt(match[3]),
      episodeTitle: match[4].trim()
    };
  }
  return null;
}
```

### 3.2 Reddit Discussion Discovery

#### Reddit API Strategy

**OAuth Flow (Recommended for scalability):**
1. Register extension as Reddit app
2. Use OAuth 2.0 client_credentials flow
3. Obtain access token
4. Query Reddit API endpoints

**Without OAuth (Web scraping fallback):**
- Use `site:reddit.com` searches via Google Custom Search
- Directly query Reddit search (rate-limited)

#### Search Query Construction

```javascript
// Build search query for Reddit
function buildRedditQuery(showInfo) {
  const { show, season, episode } = showInfo;
  
  // Primary: Exact match with official naming
  const queries = [
    `subreddit:television "${show}" S${season}E${episode} discussion`,
    `site:reddit.com "${show}" season ${season} episode ${episode} discussion`,
    `site:reddit.com "${show}" s${season}e${episode}`,
  ];
  
  return queries;
}
```

#### Implementation (Using Reddit PRAW API via Node backend or direct fetch):

```javascript
async function searchRedditDiscussions(showInfo) {
  const { show, season, episode } = showInfo;
  const searchTerm = `${show} S${season}E${episode} discussion`;
  
  const response = await fetch(
    `https://www.reddit.com/r/television/search.json?q=${encodeURIComponent(searchTerm)}&sort=new&limit=10`,
    {
      headers: {
        'User-Agent': 'NetflixRedditExtension/1.0'
      }
    }
  );
  
  const data = await response.json();
  return data.data.children.map(post => ({
    title: post.data.title,
    url: `https://reddit.com${post.data.permalink}`,
    score: post.data.score,
    comments: post.data.num_comments,
    created: post.data.created_utc
  }));
}
```

### 3.3 Handling Netflix Protection

#### Challenge: Content Security Policy (CSP)

Netflix has strict CSP headers. Solution:
- **Content scripts run in isolated world** (Manifest V3)
- Access to Netflix DOM but limited cross-origin access
- Service worker handles all Reddit API calls
- Message passing between layers

#### Key Constraint: No Direct XHR from Content Script
```javascript
// ❌ DON'T DO THIS (will be blocked by CSP)
fetch('https://reddit.com/...')  // BLOCKED in content script

// ✅ DO THIS (send to service worker)
chrome.runtime.sendMessage({
  type: 'SEARCH_REDDIT',
  showInfo: { show, season, episode }
});
```

---

## 4. API Integration Details

### 4.1 Reddit API Options

#### Option A: Reddit Official API (OAuth)

**Pros:**
- Unlimited rate limits (with OAuth)
- Official support
- Reliable

**Cons:**
- Requires backend server for OAuth flow
- Complex setup
- Rate limit: 60 requests/minute for user-agent auth

**Setup:**
1. Register at https://www.reddit.com/prefs/apps
2. Create "installed app" type
3. Implement OAuth 2.0 client_credentials or refresh token flow

#### Option B: Unofficial Search (Simple)

**Pros:**
- No authentication needed
- Quick implementation
- Works immediately

**Cons:**
- Rate limited (~10 requests/minute)
- Search quality varies
- May break if Reddit changes

**Recommended for MVP:** Use Option B for proof-of-concept, migrate to Option A for production.

### 4.2 Rate Limiting Strategy

```javascript
// Implement cache + cooldown to respect rate limits
class RedditCache {
  constructor() {
    this.cache = new Map();
    this.requestTimings = [];
  }
  
  async search(query) {
    // Check cache first (24-hour TTL)
    const cached = this.cache.get(query);
    if (cached && Date.now() - cached.timestamp < 86400000) {
      return cached.data;
    }
    
    // Check rate limit (10 requests per minute)
    this.requestTimings = this.requestTimings.filter(
      t => Date.now() - t < 60000
    );
    
    if (this.requestTimings.length >= 10) {
      throw new Error('Rate limit exceeded. Try again in 60 seconds.');
    }
    
    // Make request
    const data = await this._fetchFromReddit(query);
    this.cache.set(query, { data, timestamp: Date.now() });
    this.requestTimings.push(Date.now());
    
    return data;
  }
}
```

---

## 5. Data Flow & Message Passing

### 5.1 Content Script → Service Worker Communication

```javascript
// content.js - Detect video and send to service worker
function monitorNetflixPlayback() {
  const observer = new MutationObserver(() => {
    const titleElement = document.querySelector('h1[data-uia="playerTitle"]');
    if (titleElement) {
      const showInfo = parseNetflixShowInfo(titleElement.textContent);
      
      if (showInfo) {
        chrome.runtime.sendMessage({
          type: 'SHOW_DETECTED',
          payload: showInfo
        });
      }
    }
  });
  
  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}
```

### 5.2 Service Worker Message Handler

```javascript
// background.js - Handle incoming messages
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'SHOW_DETECTED') {
    handleShowDetected(message.payload)
      .then(results => {
        sendResponse({ success: true, data: results });
      })
      .catch(error => {
        sendResponse({ success: false, error: error.message });
      });
    
    return true; // Keep channel open for async response
  }
});

async function handleShowDetected(showInfo) {
  // Store current show info
  await chrome.storage.local.set({ currentShowInfo: showInfo });
  
  // Search Reddit
  const discussions = await searchRedditDiscussions(showInfo);
  
  // Store results
  await chrome.storage.local.set({ redditThreads: discussions });
  
  // Notify popup (if open)
  chrome.runtime.sendMessage({
    type: 'REDDIT_RESULTS',
    payload: discussions
  }).catch(() => {
    // Popup not open, that's ok
  });
  
  return discussions;
}
```

### 5.3 Service Worker → Popup Communication

```javascript
// popup.js - Listen for updates from service worker
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'REDDIT_RESULTS') {
    displayResults(message.payload);
  }
});

// Also query storage directly when popup opens
async function initializePopup() {
  const { currentShowInfo, redditThreads } = await chrome.storage.local.get([
    'currentShowInfo',
    'redditThreads'
  ]);
  
  if (currentShowInfo) {
    displayShowInfo(currentShowInfo);
  }
  
  if (redditThreads) {
    displayResults(redditThreads);
  } else {
    showLoadingState();
  }
}
```

---

## 6. Implementation Roadmap

### Phase 1: MVP (Week 1)
- [ ] Set up project structure and Manifest V3
- [ ] Implement Netflix episode detection (Method 1)
- [ ] Build basic popup UI
- [ ] Implement Reddit search (unofficial API)
- [ ] Test on 5-10 Netflix shows
- [ ] Basic error handling

### Phase 2: Enhancement (Week 2)
- [ ] Add caching mechanism
- [ ] Improve UI/UX with episode thumbnails
- [ ] Add settings page (search preferences)
- [ ] Implement rate limiting
- [ ] Add keyboard shortcuts
- [ ] Better parsing for multi-season shows

### Phase 3: Production (Week 3)
- [ ] Migrate to official Reddit OAuth
- [ ] Add analytics
- [ ] Publish to Chrome Web Store
- [ ] Create documentation
- [ ] Set up backend (if using OAuth)
- [ ] Performance optimization

---

## 7. File Structure

```
netflix-reddit-extension/
├── manifest.json              # Extension configuration
├── background.js              # Service worker
├── content.js                 # Netflix page injection
├── popup.html                 # Popup UI
├── popup.js                   # Popup logic
├── popup.css                  # Popup styles
├── styles/
│   └── common.css            # Shared styles
├── icons/
│   ├── icon-16.png
│   ├── icon-48.png
│   ├── icon-128.png
│   └── icon-256.png
├── utils/
│   ├── redditClient.js       # Reddit API wrapper
│   ├── parsingUtils.js       # Episode parsing
│   └── cacheManager.js       # Caching logic
├── options.html              # Settings page (future)
├── options.js                # Settings logic (future)
└── README.md                 # Documentation
```

---

## 8. Key Considerations & Challenges

### 8.1 Netflix Detection Edge Cases

| Case | Solution |
|------|----------|
| Movie vs Episode | Check for "Season X, Episode Y" in title |
| Still in intro/credits | Still valid - discussion includes full episode |
| Live events (standup) | Filter by episode format regex |
| International titles | Search by both show name and episode number |
| Non-English shows | Search Reddit globally, add language detection |

### 8.2 Reddit Search Challenges

| Challenge | Solution |
|-----------|----------|
| No exact thread match | Show "closest matches" and manual search box |
| Old episodes | Extend search to 2+ years old |
| Multiple subreddits | Search r/television, r/[showname], franchise subs |
| Spoiler threads mixed with non-spoiler | Let user choose what to show |
| Rate limiting | Cache results aggressively, implement backoff |

### 8.3 Security & Privacy

**Data Handling:**
- Never store sensitive Netflix data
- Don't track user viewing habits on backend
- Only store what's needed: show name, season, episode
- Clear storage on extension uninstall

**Permissions Minimization:**
```json
// manifest.json - Only request essential permissions
"permissions": [
  "storage",
  "activeTab",
  "webRequest",
  "tabs"
],
"host_permissions": [
  "https://www.netflix.com/*",
  "https://www.reddit.com/*"
]
```

**CSP Compliance:**
- No inline scripts in HTML (use external .js files)
- No eval() or Function()
- Use nonce tokens for styles if needed

### 8.4 Performance Optimization

```javascript
// Debounce episode detection to avoid excessive API calls
function debounceSearch(fn, delay = 2000) {
  let timeout;
  return function(...args) {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn(...args), delay);
  };
}

// Use chrome.storage instead of localStorage
// Limit popup re-renders with memoization
// Cache Reddit responses for 24 hours
```

---

## 9. Detailed Getting Started Prompt

```
===== NETFLIX REDDIT EXTENSION - DEVELOPMENT PROMPT =====

PROJECT: Chrome Extension that shows Reddit discussions for Netflix episodes

REQUIREMENTS:
1. Detect the Netflix episode currently playing
   - Extract show name, season number, episode number, episode title
   - Monitor for episode changes (user clicks next episode)
   - Handle both movies and TV episodes

2. Search Reddit for episode discussions
   - Query multiple subreddits (r/television, r/[showname], etc.)
   - Return top 10 matching threads sorted by relevance
   - Display: thread title, upvotes, comment count, link

3. Display in Chrome popup
   - Show current episode info at top
   - List Reddit threads with live links
   - "Open in Reddit" button for each thread
   - Loading states and error messages

4. Handle edge cases
   - Multiple shows in one session
   - Rate limiting on Reddit API
   - Show not found on Reddit
   - Netflix title format variations

TECH STACK:
- Manifest V3 (Chrome's latest standard)
- Service Worker (background.js) for API calls
- Content Script (content.js) for Netflix detection
- Popup UI (HTML/CSS/JS)
- Reddit API (unofficial search for MVP, OAuth for production)
- chrome.storage.local for caching

ARCHITECTURE PATTERN:
Netflix page → Content Script → Service Worker → Reddit API
                                      ↓
                                  Popup UI

FIRST IMPLEMENTATION PRIORITY:
1. Create manifest.json with correct permissions
2. Implement netflix.com episode title detection and parsing
3. Build Reddit search function using simple fetch
4. Create basic popup UI to display results
5. Test message passing between content script and service worker

CODE STRUCTURE RECOMMENDATION:
- manifest.json: Permissions + script registration
- background.js: Message handler + Reddit API calls + caching
- content.js: Document observer + episode detection + title parsing
- popup.js: UI updates + result display + link handling
- utils/redditClient.js: Reddit API wrapper with rate limiting
- utils/parsingUtils.js: Netflix title parser functions

DEPLOYMENT STEPS:
1. Load unpacked extension in chrome://extensions/
2. Test on 10 different Netflix shows
3. Verify Reddit search returns relevant threads
4. Check popup displays correctly
5. Test edge cases (movies, multi-season shows, etc.)
6. Submit to Chrome Web Store (requires developer account)

EXPECTED CHALLENGES & SOLUTIONS:
- Netflix doesn't expose episode data → Parse page title/DOM
- Content Script has CSP restrictions → Use Service Worker for Reddit calls
- Reddit rate limiting → Implement caching (24-hour TTL)
- Multiple subreddits for one show → Search multiple known subs
- Show not found → Provide manual search box fallback

APIS & ENDPOINTS:
- Reddit Search: https://www.reddit.com/r/{subreddit}/search.json?q={query}
- No auth needed for MVP (rate limited)
- Optional: Reddit OAuth endpoint for production

TESTING CHECKLIST:
□ Episode detection works on Breaking Bad
□ Episode detection works on The Crown
□ Episode detection works on Stranger Things  
□ Reddit search returns relevant threads
□ Popup opens automatically when episode detected
□ Links click through correctly
□ Handles show not found gracefully
□ Caching works (doesn't search same episode twice)
□ Works across multiple tabs
□ Respects rate limits

Next step: Create manifest.json and project structure first!
```

---

## 10. Best Practices Applied

### 10.1 Chrome Extension Development
✓ **Manifest V3:** Modern, secure standard required by Chrome  
✓ **Service Workers:** Efficient, don't block main thread  
✓ **Message Passing:** Secure inter-component communication  
✓ **Storage API:** Use chrome.storage, not localStorage  
✓ **Content Security Policy:** No inline scripts, nonces for styles  
✓ **Permission Minimization:** Only request what's needed  

### 10.2 Performance
✓ **Caching:** 24-hour TTL for Reddit results  
✓ **Debouncing:** Prevent excessive API calls during playback  
✓ **Lazy Loading:** Load UI only when popup opens  
✓ **Efficient DOM Querying:** Use specific selectors, cache queries  

### 10.3 Error Handling
✓ **Graceful Degradation:** Show fallback UI if Reddit unavailable  
✓ **User Feedback:** Loading states, error messages, retry buttons  
✓ **Rate Limit Handling:** Inform user when limit reached  
✓ **Logging:** Send errors to console for debugging  

### 10.4 User Experience
✓ **Auto-Detection:** Popup activates automatically  
✓ **Quick Access:** Results displayed in <2 seconds  
✓ **Keyboard Shortcuts:** Quick-open extension  
✓ **Settings Page:** Let users customize search scope  

---

## 11. Production Checklist

Before Chrome Web Store Submission:

- [ ] **Code Quality**
  - [ ] No console.log() statements
  - [ ] Proper error handling throughout
  - [ ] Code minified and bundled
  - [ ] No security vulnerabilities (no eval, proper CSP)

- [ ] **Testing**
  - [ ] Works on latest Chrome version
  - [ ] Tested on 20+ different shows
  - [ ] Works offline gracefully
  - [ ] No memory leaks (check DevTools)
  - [ ] Performance acceptable (<2s load time)

- [ ] **Documentation**
  - [ ] Clear README.md
  - [ ] Icon requirements met (16x16, 48x48, 128x128, 256x256)
  - [ ] Privacy policy drafted (if collecting any data)
  - [ ] Terms of service reviewed

- [ ] **Chrome Web Store**
  - [ ] Developer account created
  - [ ] $5 registration fee paid
  - [ ] Compelling extension description written
  - [ ] Screenshot and promotional images prepared
  - [ ] Support email configured

---

## 12. Future Enhancements

**Phase 4 (Post-Launch):**
- [ ] Multi-language support
- [ ] Save favorite discussions
- [ ] Filter by discussion type (spoiler/no-spoiler)
- [ ] Show Reddit karma trend over time
- [ ] Integration with IMDb ratings
- [ ] Export discussion links to email
- [ ] Dark mode for popup
- [ ] Analytics dashboard (non-tracking)
- [ ] Context menu integration
- [ ] Keyboard shortcuts customization

---

## Conclusion

This extension is a moderate-complexity project perfectly suited for your background in voice automation and API integration. The main challenges are:

1. **Netflix Detection** - Solved via DOM parsing
2. **Reddit Integration** - Simple fetch for MVP
3. **Message Passing** - Chrome's standard pattern
4. **Rate Limiting** - Cache-based approach

The MVP is achievable in 1-2 weeks. Start with the Manifest and Netflix detection, then add Reddit search, then build the UI.

**Next Action:** Begin with the Getting Started Prompt in Section 9 and create your project structure!
