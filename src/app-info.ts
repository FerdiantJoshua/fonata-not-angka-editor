import packageJson from "../package.json"
import { contactEmailAddress } from "@/src/lib/contact-email"

// Shown in Help → About. Bump APP_RELEASE_DATE together with package.json's version on each release.
export const APP_NAME = "Fonata"
export const APP_VERSION: string = packageJson.version
export const APP_RELEASE_DATE = "2026-11-21"
export const APP_AUTHOR = "Ferdiant Joshua Muis"
// Built at runtime so the address never sits whole in the JS bundle (anti-spam, see contact-email.ts).
export const APP_EMAIL = contactEmailAddress()
export const APP_URL = "fonata.justquarter.com"
export const APP_LICENSE = "AGPL-3.0"
