# StreamChat – Reddit Discussions

🎬 **Find Reddit discussions for the show or movie you're streaming!**

![Version](https://img.shields.io/badge/version-2.0.0-blue.svg)
![Manifest](https://img.shields.io/badge/manifest-v3-green.svg)
![License](https://img.shields.io/badge/license-MIT-yellow.svg)

## 🚀 Features

- **Multi-Platform Support**: Works with Netflix, Disney+, Prime Video, Max, Hulu, Apple TV+, Paramount+, and Peacock
- **Automatic Detection**: Detects the show/episode you're watching
- **Instant Search**: Finds relevant Reddit discussion threads
- **Smart Caching**: Caches results to reduce API calls (24-hour TTL)
- **Rate Limiting**: Respects Reddit's API limits
- **Beautiful UI**: Modern glassmorphism design with sleek purple theme

## 🎯 Supported Streaming Services

| Service | Support |
|---------|---------|
| Netflix | ✅ Full |
| Disney+ | ✅ Full |
| Prime Video | ✅ Full |
| Max (HBO Max) | ✅ Full |
| Hulu | ✅ Full |
| Apple TV+ | ✅ Full |
| Paramount+ | ✅ Full |
| Peacock | ✅ Full |

## 🛠 Installation

### From Source (Development)

1. Clone this repository:
   ```bash
   git clone https://github.com/yourusername/streamchat-ext.git
   cd streamchat-ext
   ```

2. Open Chrome and navigate to `chrome://extensions/`

3. Enable **Developer mode** (toggle in top right)

4. Click **Load unpacked** and select the project folder

5. The extension icon should appear in your toolbar!

## 📁 Project Structure

```
streamchat-ext/
├── manifest.json                    # Extension manifest (MV3)
│
├── src/
│   ├── background/
│   │   └── index.js                 # Service worker
│   │
│   ├── content/
│   │   ├── index.js                 # Content script entry
│   │   └── streamingDetector.js     # Multi-service detection
│   │
│   ├── popup/
│   │   ├── popup.html               # Popup UI
│   │   ├── popup.js                 # Popup logic
│   │   └── popup.css                # Popup styles
│   │
│   ├── services/
│   │   └── cacheManager.js          # Smart caching
│   │
│   └── utils/
│       ├── constants.js             # Shared constants
│       └── helpers.js               # Utility functions
│
├── assets/
│   └── icons/                       # Extension icons
│
└── README.md
```

## 🔧 How It Works

1. **Content Script** runs on streaming service pages and detects when you start watching
2. **Streaming Detector** identifies the service and parses the title to extract show info
3. **Service Worker** receives the detection and queries Reddit's search API
4. **Reddit Client** builds smart search queries and ranks results by relevance
5. **Popup** displays the found discussions with scores and comment counts

## 🔒 Privacy

This extension:
- **Does NOT** track your viewing history
- **Does NOT** send any data to external servers (besides Reddit's public API)
- **Does NOT** require any account or sign-in
- Only stores the current episode info locally for caching

## 🐛 Troubleshooting

### Extension doesn't detect the show
- Make sure you're on a watch/video page
- Try refreshing the page
- Some non-English titles may have detection issues

### No discussions found
- Click "Search Reddit manually" for a broader search
- Older or less popular shows may have fewer discussions

### Rate limit reached
- Wait 60 seconds and try again
- Cached results don't count against the limit

## 📜 License

This project is licensed under the MIT License.

---

**Made with ❤️ for binge-watchers who love Reddit discussions**
