# Netflix Reddit Discussion Extension

🎬 **Find Reddit discussions for the Netflix episode you're currently watching!**

![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)
![Manifest](https://img.shields.io/badge/manifest-v3-green.svg)
![License](https://img.shields.io/badge/license-MIT-yellow.svg)

## 🚀 Features

- **Automatic Detection**: Detects the episode you're watching on Netflix
- **Instant Search**: Finds relevant Reddit discussion threads
- **Smart Caching**: Caches results to reduce API calls (24-hour TTL)
- **Rate Limiting**: Respects Reddit's API limits
- **Beautiful UI**: Modern glassmorphism design with Netflix-inspired theme
- **Multi-Format Support**: Handles various Netflix title formats

## 📷 Screenshots

*Coming soon*

## 🛠 Installation

### From Source (Development)

1. Clone this repository:
   ```bash
   git clone https://github.com/yourusername/netflix-reddit-ext.git
   cd netflix-reddit-ext
   ```

2. Open Chrome and navigate to `chrome://extensions/`

3. Enable **Developer mode** (toggle in top right)

4. Click **Load unpacked** and select the project folder

5. The extension icon should appear in your toolbar!

### From Chrome Web Store

*Coming soon*

## 📁 Project Structure

```
netflix-reddit-ext/
├── manifest.json                    # Extension manifest (MV3)
│
├── src/
│   ├── background/
│   │   ├── index.js                 # Service worker entry
│   │   ├── messageHandler.js        # Chrome message routing
│   │   └── storageManager.js        # Storage abstraction
│   │
│   ├── content/
│   │   ├── index.js                 # Content script entry
│   │   ├── netflixDetector.js       # Netflix detection logic
│   │   └── domObserver.js           # DOM mutation observer
│   │
│   ├── popup/
│   │   ├── popup.html               # Popup UI
│   │   ├── popup.js                 # Popup logic
│   │   └── popup.css                # Popup styles
│   │
│   ├── services/
│   │   ├── redditClient.js          # Reddit API wrapper
│   │   └── cacheManager.js          # Smart caching
│   │
│   └── utils/
│       ├── constants.js             # Shared constants
│       ├── parseUtils.js            # Episode parsing
│       ├── messageTypes.js          # Message definitions
│       └── helpers.js               # Utility functions
│
├── assets/
│   └── icons/                       # Extension icons
│
├── .gitignore
└── README.md
```

## 🔧 How It Works

1. **Content Script** runs on Netflix pages and detects when you start watching
2. **DOM Observer** monitors for episode changes (next episode, new show, etc.)
3. **Netflix Detector** parses the title to extract show name, season, and episode
4. **Service Worker** receives the detection and queries Reddit's search API
5. **Reddit Client** builds smart search queries and ranks results by relevance
6. **Popup** displays the found discussions with scores and comment counts

## 🎯 Supported Formats

The extension can parse various Netflix title formats:

- `Breaking Bad: Season 5, Episode 14 - Ozymandias`
- `Stranger Things: Season 4: Episode 7`
- `The Crown S01E05`
- Movie titles with and without years

## ⚙️ Configuration

Currently, the extension works out of the box. Future versions will include:

- [ ] Custom subreddit preferences
- [ ] Dark/Light mode toggle
- [ ] Spoiler filtering options
- [ ] Number of results preference

## 🔒 Privacy

This extension:
- **Does NOT** track your viewing history
- **Does NOT** send any data to external servers (besides Reddit's public API)
- **Does NOT** require any account or sign-in
- Only stores the current episode info locally for caching

## 🐛 Troubleshooting

### Extension doesn't detect the episode
- Make sure you're on a Netflix watch page (URL contains `/watch/`)
- Try refreshing the page
- Some non-English titles may have detection issues

### No discussions found
- Official discussion threads may not exist for all shows
- Try clicking "Search Reddit manually" for a broader search
- Older or less popular shows may have fewer discussions

### Rate limit reached
- The extension respects Reddit's rate limits (10 requests/minute)
- Wait 60 seconds and try again
- Cached results don't count against the limit

## 🤝 Contributing

Contributions are welcome! Please:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📜 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- Netflix for their amazing streaming service
- Reddit for their public API
- The Chrome Extensions team for Manifest V3

---

**Made with ❤️ for binge-watchers who love Reddit discussions**
