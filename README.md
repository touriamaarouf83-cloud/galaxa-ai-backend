# Galaxa Stock Engine V2

A React stock browser with client-side search against:

- Wikimedia Commons
- Internet Archive
- NASA Images and Video Library

## Requirements

- React 18+
- Node.js 22+
- Vite 5+

## Install into an existing React app

Copy these folders and files into your frontend project:

- `src/components/stock/`
- `src/services/stock/`
- `src/data/stock-fallback.json`

The browser component imports its CSS and fallback JSON automatically.

## Use the component

```jsx
import StockMediaBrowser from "./components/stock/StockMediaBrowser";

<StockMediaBrowser
  onSelectMedia={(media) => addMediaToTimeline(media)}
/>
