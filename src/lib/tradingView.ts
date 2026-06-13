import type {
  TelegramStatus,
  TradingViewLaunchResult,
  TradingViewStatus
} from "../types";

export async function loadTradingViewStatus(port = 9222): Promise<TradingViewStatus> {
  const response = await fetch(`/api/tradingview/status?port=${port}`);

  if (!response.ok) {
    throw new Error(`TradingView status failed with ${response.status}`);
  }

  return (await response.json()) as TradingViewStatus;
}

export async function launchTradingView(port = 9222): Promise<TradingViewLaunchResult> {
  const response = await fetch(`/api/tradingview/launch?port=${port}`);

  if (!response.ok) {
    throw new Error(`TradingView launch failed with ${response.status}`);
  }

  return (await response.json()) as TradingViewLaunchResult;
}

export async function loadTelegramStatus(): Promise<TelegramStatus> {
  const response = await fetch("/api/telegram/status");

  if (!response.ok) {
    throw new Error(`Telegram status failed with ${response.status}`);
  }

  return (await response.json()) as TelegramStatus;
}

export async function sendTelegramTestAlert(): Promise<TelegramStatus> {
  const response = await fetch("/api/telegram/test");

  if (!response.ok) {
    throw new Error(`Telegram test failed with ${response.status}`);
  }

  return (await response.json()) as TelegramStatus;
}
