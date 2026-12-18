"use client";
import { useEffect } from "react";
export default function ViewTracker({ item }: { item: string }) {
  useEffect(() => {
    let vid = localStorage.getItem("rs_vid");
    if (!vid) { vid = String(Math.floor(Math.random() * 1e12)); localStorage.setItem("rs_vid", vid); }
    navigator.sendBeacon("/api/events", JSON.stringify({ visitor: vid, item, type: "view" }));
  }, [item]);
  return null;
}
