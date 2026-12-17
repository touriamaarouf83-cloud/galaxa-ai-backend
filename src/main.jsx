import React from "react";
import { createRoot } from "react-dom/client";
import StockMediaBrowser from "./services/components/stock/StockMediaBrowser";

function App() {
  return (
    <main
      style={{
        minHeight: "100vh",
        padding: 24,
        background: "#0b0c11"
      }}
    >
      <StockMediaBrowser
        onSelectMedia={(item) => console.log("Selected:", item)}
      />
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
