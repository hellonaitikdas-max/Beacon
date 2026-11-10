import type { TravelRouteInput } from "@workspace/api-zod";
import { validCalendarDate } from "./events";
import { HttpError } from "./tenant";

export const normalizeDestination = (s: string) => s.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("en-IN");
export const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const departureTime = (date: string, time: string) => Date.parse(`${date}T${time}:00+05:30`);

export function externalTravelKey(date: string, link: string) {
  const url = new URL(link);
  url.hash = "";
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  url.searchParams.sort();
  return `external:${date}:${url.href}`;
}

export function validateTravelDraft(input: TravelRouteInput, now = Date.now()) {
  const origin = input.origin.trim(), destination = input.destination.trim();
  if (origin.length < 2 || origin.length > 200 || destination.length < 2 || destination.length > 200) throw new HttpError(400, "Start and destination must be 2–200 characters.");
  if (!validCalendarDate(input.travelDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.travelTime)) throw new HttpError(400, "Choose a real date and a valid IST departure time.");
  if (!(departureTime(input.travelDate, input.travelTime) > now)) throw new HttpError(400, "Departure must be in the future (IST).");
  if (!["ride_needed", "ride_offered"].includes(input.type)) throw new HttpError(400, "Choose Ride Needed or Ride Offered.");
  if (!Number.isInteger(input.seatsAvailable) || input.seatsAvailable < 1 || input.seatsAvailable > 100) throw new HttpError(400, "Seats must be a whole number from 1 to 100.");
  const paise = input.budgetInr * 100;
  if (!Number.isFinite(paise) || paise < 0 || paise > 100000000 || Math.abs(paise - Math.round(paise)) > 0.000001) throw new HttpError(400, "Enter a per-person budget from ₹0 to ₹10,00,000, with at most two decimal places.");
  return { origin, destination, destinationKey: normalizeDestination(destination),
    travelDate: input.travelDate, travelTime: input.travelTime, type: input.type,
    seatsAvailable: input.seatsAvailable, budgetPaise: Math.round(paise) };
}
