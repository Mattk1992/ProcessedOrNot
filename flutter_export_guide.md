# ProcessedOrNot — Flutter Export Guide

This document contains everything needed to recreate the ProcessedOrNot Scanner as a Flutter mobile application.

---

## Table of Contents
1. [API Endpoints Documentation](#1-api-endpoints-documentation)
2. [Database Schema](#2-database-schema)
3. [Business Logic Summary](#3-business-logic-summary)
4. [UI / Screen Inventory](#4-ui--screen-inventory)

---

## 1. API Endpoints Documentation

**Base URL (Development):** `http://localhost:5000`  
**Base URL (Production):** Your deployed Replit domain  
**Authentication:** Session-based (cookie). After login, the session cookie is sent automatically. The Flutter app will need to store and send this cookie (or switch to JWT tokens).

---

### 1.1 Authentication & User Management

| Method | Path | Request Body | Response |
|--------|------|--------------|----------|
| `POST` | `/api/auth/register` | `{ username, email, password, firstName, lastName, timezone, language }` | `{ message, user, redirectTo }` |
| `POST` | `/api/auth/login` | `{ username, password, keepLoggedIn }` | `{ message, user }` |
| `POST` | `/api/auth/logout` | None | `{ message }` |
| `GET` | `/api/auth/me` | None | `{ user }` |
| `PUT` | `/api/auth/profile` | `{ firstName, lastName, email, timezone, dailyCaloriesGoal }` | `{ message, user }` |
| `PUT` | `/api/auth/account-type` | `{ accountType }` — values: `Admin`, `Regular`, `Paid` | `{ message, user }` |
| `POST` | `/api/auth/forgot-password` | `{ email }` | `{ message }` |
| `POST` | `/api/auth/reset-password` | `{ token, password }` | `{ message }` |
| `POST` | `/api/auth/change-password` | `{ currentPassword, newPassword }` | `{ message }` |
| `GET` | `/api/auth/verify-email?token=xxx` | Query param: `token` | `{ message }` |

**User object shape:**
```json
{
  "id": 1,
  "username": "johndoe",
  "email": "john@example.com",
  "firstName": "John",
  "lastName": "Doe",
  "accountType": "Regular",
  "timezone": "UTC",
  "language": "en",
  "onboardingCompleted": true,
  "dailyCaloriesGoal": 2000,
  "isEmailVerified": true,
  "lastLoginAt": "2025-01-01T00:00:00.000Z",
  "createdAt": "2025-01-01T00:00:00.000Z"
}
```

---

### 1.2 Product Search & Data

| Method | Path | Request / Params | Response |
|--------|------|-----------------|----------|
| `POST` | `/api/products/search` | `{ query: string, filters: { includeBrands?, excludeBrands? } }` | Product object |
| `GET` | `/api/products/:barcode` | URL param: barcode string | Product object |
| `POST` | `/api/products` | Full `InsertProduct` + `language` string | Created product object |
| `GET` | `/api/products/:barcode/analysis` | Query: `language` | AI ingredient analysis |
| `GET` | `/api/products/:barcode/glycemic` | Query: `language` | AI glycemic analysis |
| `GET` | `/api/products/:barcode/nutribot-insight` | Query: `language` | `{ insight: string }` |
| `GET` | `/api/products/:barcode/fun-facts` | Query: `language` | `{ facts: string }` |
| `POST` | `/api/analyze-carbon-footprint` | `{ productName, ingredients, nutriments, barcode, userId }` | Carbon footprint data |

**Product object shape:**
```json
{
  "id": 100,
  "barcode": "5449000000996",
  "productName": "Coca-Cola Classic",
  "brands": "Coca-Cola",
  "imageUrl": "https://...",
  "ingredientsText": "Carbonated water, sugar, ...",
  "nutriments": {
    "energy_100g": 180,
    "fat_100g": 0,
    "saturated_fat_100g": 0,
    "carbohydrates_100g": 10.6,
    "sugars_100g": 10.6,
    "proteins_100g": 0,
    "salt_100g": 0,
    "fiber_100g": 0
  },
  "processingScore": 8,
  "processingExplanation": "Ultra-processed food...",
  "glycemicIndex": 63,
  "glycemicLoad": 6.7,
  "glycemicExplanation": "High glycemic impact...",
  "nutriBotInsight": "This product is...",
  "funFacts": "Did you know...",
  "nutritionSpotlight": "...",
  "ingredientsList": [...],
  "glycemicImpact": "...",
  "nutritionFact": "...",
  "processingAnalysis": "...",
  "ingredientCategories": { "ultraProcessed": [...], "processed": [...], "minimal": [...] },
  "productionProcess": "...",
  "carbonFootprint": 0.35,
  "carbonFootprintExplanation": "...",
  "dataSource": "OpenFoodFacts",
  "lastUpdated": "2025-01-01T00:00:00.000Z"
}
```

---

### 1.3 Nutrition Diary & Goals

| Method | Path | Request / Params | Response |
|--------|------|-----------------|----------|
| `GET` | `/api/nutrition/diary` | Query: `date` (YYYY-MM-DD) | Array of diary entries |
| `POST` | `/api/nutrition/diary` | `InsertDiaryEntry` object | Created diary entry |
| `PUT` | `/api/nutrition/diary/:id` | Partial diary entry fields | Updated diary entry |
| `DELETE` | `/api/nutrition/diary/:id` | None | `{ success: true }` |
| `GET` | `/api/nutrition/goals` | None | User goals object |
| `POST` | `/api/nutrition/goals` | Goals object | Created goals |
| `PUT` | `/api/nutrition/goals` | Goals update fields | Updated goals |
| `GET` | `/api/nutrition/progress` | Query: `date` | Daily progress stats |
| `GET` | `/api/nutrition/daily-stats/:date?` | Optional URL date param | Daily aggregate stats |
| `GET` | `/api/nutrition/meal-times` | None | Meal times configuration |
| `POST` | `/api/nutrition/meal-times` | Meal times + percentage object | Saved configuration |

**Diary entry object shape:**
```json
{
  "id": 1,
  "userId": 26,
  "productBarcode": "5449000000996",
  "productName": "Coca-Cola Classic",
  "calories": 180,
  "fat": 0,
  "carbs": 10.6,
  "proteins": 0,
  "fiber": 0,
  "salt": 0,
  "mealType": "lunch",
  "servingSize": 330,
  "consumedAt": "2025-01-01T12:00:00.000Z"
}
```

---

### 1.4 AI Services — NutriBot & Schedule Generator

| Method | Path | Request Body | Response |
|--------|------|--------------|----------|
| `POST` | `/api/nutribot/chat` | `{ message: string, history: ChatMessage[], language: string }` | `{ response: string }` |
| `POST` | `/api/nutribot/report` | `{ type, description, messageId, conversationContext }` | `{ message, reportId }` |
| `POST` | `/api/ai/generate-schedule` | `{ days, caloriesPerDay, preferences, dietaryRestrictions }` | `{ success, calendarEntry, schedule }` |
| `GET` | `/api/calendar/active` | None | Array of active schedule entries |

**ChatMessage shape:**
```json
{ "role": "user" | "assistant", "content": "string" }
```

---

### 1.5 Recipes

| Method | Path | Request / Params | Response |
|--------|------|-----------------|----------|
| `POST` | `/api/recipes/search` | `{ query, filters: { cuisine?, difficulty?, maxTime?, maxCalories? }, language }` | `{ recipes: Recipe[] }` |
| `GET` | `/api/recipes/saved` | None | Array of saved recipes |
| `POST` | `/api/recipes/save` | Recipe object | `{ message, success, savedRecipe }` |
| `DELETE` | `/api/recipes/saved/:recipeId` | None | `{ message, success }` |
| `GET` | `/api/recipes/is-saved/:recipeId` | None | `{ success, isSaved: boolean }` |

---

### 1.6 User Profile & Onboarding

| Method | Path | Request Body | Response |
|--------|------|--------------|----------|
| `GET` | `/api/user/onboarding` | None | Onboarding profile object |
| `POST` | `/api/user/onboarding` | Full onboarding data object | `{ message, onboarding }` |
| `PUT` | `/api/user/onboarding` | Partial onboarding update | `{ message, onboarding }` |
| `GET` | `/api/user/settings` | None | Array of user settings |
| `PUT` | `/api/user/settings/:key` | `{ settingValue }` | Updated setting |
| `GET` | `/api/user/search-history` | None | Array of user's search history |
| `DELETE` | `/api/user/search-history/:id` | None | `{ message }` |
| `GET` | `/api/user/weight-entries` | None | Array of weight entries |
| `POST` | `/api/user/weight-entries` | `{ weight, unit, bodyFatPercentage?, date? }` | Created weight entry |
| `DELETE` | `/api/user/weight-entries/:id` | None | `{ message }` |

**Onboarding data shape:**
```json
{
  "userId": 26,
  "age": 30,
  "gender": "male",
  "height": 180,
  "weight": 75,
  "activityLevel": "moderate",
  "dietaryPreferences": ["vegetarian"],
  "allergies": ["nuts"],
  "medicalConditions": ["diabetes"],
  "healthGoals": ["weight_loss"],
  "dailyCarbsPercentage": 50,
  "dailyFatPercentage": 30,
  "dailyProteinPercentage": 20,
  "maxProcessingScore": 6
}
```

---

### 1.7 Notifications

| Method | Path | Request | Response |
|--------|------|---------|----------|
| `GET` | `/api/notifications` | None | Array of notification objects |
| `GET` | `/api/notifications/unread-count` | None | `{ count: number }` |
| `PUT` | `/api/notifications/:id/read` | None | Updated notification |
| `PUT` | `/api/notifications/mark-all-read` | None | `{ message }` |
| `DELETE` | `/api/notifications/:id` | None | `{ message }` |

---

### 1.8 Admin Endpoints (Admin account type required)

| Method | Path | Request / Params | Response |
|--------|------|-----------------|----------|
| `GET` | `/api/admin/users` | None | Array of all users |
| `PUT` | `/api/admin/users/:id/role` | `{ accountType }` | `{ message, user }` |
| `GET` | `/api/admin/search-history` | None | Full search history |
| `GET` | `/api/admin/search-history/stats` | None | Search statistics |
| `GET` | `/api/admin/search-history/export` | None | CSV file download |
| `GET` | `/api/admin/settings/:key` | URL param: `key` | Setting object |
| `POST` | `/api/admin/settings` | `{ settingKey, settingValue, settingType, description, category }` | Created setting |
| `PUT` | `/api/admin/settings/:key` | `{ settingValue }` | Updated setting |
| `GET` | `/api/admin/product-databases` | None | Array of database configs |
| `POST` | `/api/admin/ai-config` | `{ analysisAI: { model, temperature, maxTokens, systemPrompt } }` | `{ message, config }` |
| `POST` | `/api/admin/ai-test` | `{ model }` | `{ success, responseTime, tokensUsed }` |
| `GET` | `/api/admin/releases` | None | All release notes entries |
| `POST` | `/api/admin/releases` | `{ version, title, description, content, releaseDate }` | Created release |
| `GET` | `/api/settings/google-ads-enabled` | None | `{ enabled: boolean, source }` |

---

### 1.9 Blog & Public

| Method | Path | Request | Response |
|--------|------|---------|----------|
| `GET` | `/api/blog` | None | Array of published blog posts |
| `GET` | `/api/blog/slug/:slug` | URL param: `slug` | Single blog post |
| `GET` | `/api/settings/camera-timeout` | None | `{ timeout: number, source }` |
| `GET` | `/api/webcal/:userId/:token.ics` | URL params | iCal file |
| `POST` | `/api/device/identify` | Device metadata object | `{ success, deviceId }` |
| `POST` | `/api/voice/transcribe` | Multipart: audio file | `{ text: string }` |

---

## 2. Database Schema

Database: **PostgreSQL** via Drizzle ORM. All tables below, with columns, types, and relationships.

---

### 2.1 `users`
Primary user account table.

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `username` | `varchar` | Unique, required |
| `email` | `text` | Encrypted at rest (AES-256-CBC); unique via `emailHash` |
| `emailHash` | `varchar` | SHA-256 hash of email, used for uniqueness checks |
| `passwordHash` | `text` | bcrypt hash (12 salt rounds) |
| `firstName` | `text` | Encrypted at rest, nullable |
| `lastName` | `text` | Encrypted at rest, nullable |
| `timezone` | `varchar` | e.g., `"UTC"`, nullable |
| `language` | `varchar` | e.g., `"en"`, nullable |
| `accountType` | `varchar` | Default `"Regular"` — values: `Regular`, `Paid`, `Admin` |
| `isEmailVerified` | `boolean` | Default false |
| `emailVerificationToken` | `text` | Nullable |
| `passwordResetToken` | `text` | Nullable |
| `passwordResetExpires` | `timestamp` | Nullable |
| `onboardingCompleted` | `boolean` | Default false |
| `dailyCaloriesGoal` | `integer` | Default 2000 |
| `lastLoginAt` | `timestamp` | Nullable |
| `createdAt` | `timestamp` | Auto |
| `updatedAt` | `timestamp` | Auto |

---

### 2.2 `products`
Master product cache. All AI-generated insights are stored here.

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `barcode` | `text` | Unique (also used as text-search ID: `text-{timestamp}`) |
| `productName` | `text` | Required |
| `brands` | `text` | Nullable |
| `imageUrl` | `text` | Nullable |
| `ingredientsText` | `text` | Nullable |
| `nutriments` | `jsonb` | `{ energy_100g, fat_100g, carbohydrates_100g, proteins_100g, ... }` |
| `processingScore` | `integer` | 0–10 scale |
| `processingExplanation` | `text` | AI-generated explanation |
| `glycemicIndex` | `integer` | Nullable |
| `glycemicLoad` | `integer` | Nullable |
| `glycemicExplanation` | `text` | Nullable |
| `nutriBotInsight` | `text` | AI chatbot summary, nullable |
| `funFacts` | `text` | AI-generated fun facts, nullable |
| `nutritionSpotlight` | `text` | AI nutrition spotlight, nullable |
| `ingredientsList` | `jsonb` | Structured list, nullable |
| `glycemicImpact` | `text` | Nullable |
| `nutritionFact` | `text` | Nullable |
| `processingAnalysis` | `text` | Nullable |
| `ingredientCategories` | `jsonb` | `{ ultraProcessed, processed, minimal }` |
| `productionProcess` | `text` | Nullable |
| `carbonFootprint` | `real` | kg CO2 equivalent, nullable |
| `carbonFootprintExplanation` | `text` | Nullable |
| `additionalImages` | `jsonb` | Array of image URLs, nullable |
| `videoUrl` | `text` | Nullable |
| `mediaGallery` | `jsonb` | Nullable |
| `dataSource` | `text` | e.g., `"OpenFoodFacts"`, `"Text Search"` |
| `lastUpdated` | `text` | ISO timestamp string |

---

### 2.3 `search_history`
Logs every search. Mirrors product insight fields for history display without re-fetching.

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `searchId` | `varchar` | Unique UUID |
| `searchInput` | `text` | The original query |
| `searchInputType` | `varchar` | `"BarcodeInput"` or `"TextInput"` |
| `userId` | `integer` | FK → `users.id`, nullable (anonymous searches) |
| `productBarcode` | `text` | Nullable |
| `productName` | `text` | Nullable |
| `productBrands` | `text` | Nullable |
| `resultFound` | `boolean` | Whether search returned a product |
| `errorMessage` | `text` | If search failed, reason |
| `dataSource` | `text` | Which database served the result |
| `processingScore` | `integer` | Nullable |
| `nutriBotInsight` | `text` | Nullable (saved at search time) |
| `funFacts` | `text` | Nullable |
| `nutritionSpotlight` | `text` | Nullable |
| `ingredientCategories` | `jsonb` | Nullable |
| `glycemicImpact` | `text` | Nullable |
| `nutritionFact` | `text` | Nullable |
| `processingAnalysis` | `text` | Nullable |
| `ingredientsList` | `jsonb` | Nullable |
| `searchedAt` | `timestamp` | Auto |

---

### 2.4 `user_onboarding`
One-to-one extended health profile per user.

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `userId` | `integer` | Unique FK → `users.id` (cascade delete) |
| `age` | `integer` | Nullable |
| `gender` | `varchar` | Nullable |
| `height` | `real` | cm, nullable |
| `weight` | `real` | kg, nullable |
| `activityLevel` | `varchar` | `sedentary`, `light`, `moderate`, `active`, `very_active` |
| `dietaryPreferences` | `text[]` | e.g., `["vegetarian", "gluten-free"]` |
| `allergies` | `text[]` | e.g., `["nuts", "dairy"]` |
| `medicalConditions` | `text[]` | e.g., `["diabetes", "hypertension"]` |
| `healthGoals` | `text[]` | e.g., `["weight_loss", "muscle_gain"]` |
| `dailyCarbsPercentage` | `integer` | Default 50 |
| `dailyFatPercentage` | `integer` | Default 30 |
| `dailyProteinPercentage` | `integer` | Default 20 |
| `maxProcessingScore` | `integer` | Nullable |
| `createdAt` | `timestamp` | Auto |
| `updatedAt` | `timestamp` | Auto |

---

### 2.5 `diary_entries`
Daily nutrition log per user.

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `userId` | `integer` | FK → `users.id` (cascade delete) |
| `productBarcode` | `text` | Nullable |
| `productName` | `text` | Required |
| `calories` | `real` | Nullable |
| `fat` | `real` | Nullable |
| `carbs` | `real` | Nullable |
| `proteins` | `real` | Nullable |
| `fiber` | `real` | Nullable |
| `salt` | `real` | Nullable |
| `sugar` | `real` | Nullable |
| `mealType` | `varchar` | `breakfast`, `lunch`, `dinner`, `snack`, or custom |
| `servingSize` | `real` | grams or ml, nullable |
| `consumedAt` | `timestamp` | When the food was eaten |
| `createdAt` | `timestamp` | Auto |

---

### 2.6 `calendar_entries`
AI-generated nutrition schedules and meal plans.

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `userId` | `integer` | FK → `users.id` (cascade delete) |
| `type` | `varchar` | `"schedule"` or `"meal_plan"` |
| `title` | `text` | Plan name |
| `startDate` | `text` | ISO date string |
| `endDate` | `text` | Nullable |
| `status` | `varchar` | `"active"`, `"completed"`, `"cancelled"` |
| `dailySchedule` | `jsonb` | Full AI-generated schedule data |
| `caloriesPerDay` | `integer` | Target calories |
| `preferences` | `text` | User dietary notes |
| `progress` | `integer` | Completion percentage, nullable |
| `createdAt` | `timestamp` | Auto |

---

### 2.7 `recipes` and `saved_recipes`

**`recipes`** — External recipe cache:

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `recipeId` | `varchar` | External source ID, unique |
| `title` | `text` | Recipe name |
| `imageUrl` | `text` | Nullable |
| `ingredients` | `text[]` | List of ingredient strings |
| `instructions` | `text[]` | Step-by-step instructions |
| `nutritionInfo` | `jsonb` | Per-serving nutrition data |
| `cuisine` | `varchar` | e.g., `"Italian"` |
| `difficulty` | `varchar` | `"easy"`, `"medium"`, `"hard"` |
| `cookingTime` | `integer` | Minutes |
| `servings` | `integer` | Nullable |
| `sourceUrl` | `text` | Original URL |
| `createdAt` | `timestamp` | Auto |

**`saved_recipes`** — User's bookmarked recipes:

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `userId` | `integer` | FK → `users.id` |
| `recipeId` | `varchar` | External recipe ID |
| `title` | `text` | |
| `imageUrl` | `text` | Nullable |
| `savedAt` | `timestamp` | Auto |

---

### 2.8 Weight Tracking

**`weight_entries`:**

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `userId` | `integer` | FK → `users.id` (cascade delete) |
| `weight` | `real` | Numeric weight value |
| `unit` | `varchar` | `"kg"` or `"lbs"` |
| `bodyFatPercentage` | `real` | Nullable |
| `date` | `text` | ISO date string |
| `notes` | `text` | Nullable |
| `recordedAt` | `timestamp` | Auto |

---

### 2.9 System / Admin Tables

**`admin_settings`** — Global key-value config:

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `settingKey` | `varchar` | Unique key, e.g., `"default_ai_provider"` |
| `settingValue` | `text` | Value, e.g., `"OpenAI"` |
| `settingType` | `varchar` | `"select"`, `"toggle"`, `"text"`, etc. |
| `description` | `text` | Human-readable description |
| `category` | `varchar` | e.g., `"ai_settings"`, `"system"` |
| `createdAt` / `updatedAt` | `timestamp` | Auto |

**`user_settings`** — Per-user key-value preferences:

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `userId` | `integer` | FK → `users.id` |
| `settingKey` | `varchar` | e.g., `"ai_provider"` |
| `settingValue` | `text` | |
| `updatedAt` | `timestamp` | Auto |

**`prompt_history`** — Full audit log of every AI call:

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `sessionId` | `varchar` | Groups related AI calls |
| `feature` | `varchar` | e.g., `"ingredients_analysis"`, `"glycemic_analysis"` |
| `provider` | `varchar` | e.g., `"OpenAI"` |
| `model` | `varchar` | e.g., `"gpt-4o-mini"` |
| `userPrompt` | `text` | The user's input portion |
| `fullPrompt` | `text` | Complete prompt sent to AI |
| `aiResponse` | `text` | Full response text |
| `tokensUsed` | `integer` | Nullable |
| `responseTimeMs` | `integer` | Nullable |
| `createdAt` | `timestamp` | Auto |

**`notifications`:**

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `userId` | `integer` | FK → `users.id` |
| `type` | `varchar` | `"info"`, `"warning"`, `"success"`, `"error"` |
| `title` | `text` | Notification heading |
| `message` | `text` | Body text |
| `actionUrl` | `text` | Optional link, nullable |
| `actionText` | `text` | Optional CTA label, nullable |
| `isRead` | `boolean` | Default false |
| `isArchived` | `boolean` | Default false |
| `metadata` | `jsonb` | Extra context data, nullable |
| `createdAt` | `timestamp` | Auto |

**`product_databases`** — Configuration for cascading external API lookup:

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `name` | `varchar` | e.g., `"OpenFoodFacts"` |
| `apiEndpoint` | `text` | Base URL |
| `priority` | `integer` | Lower = tried first |
| `isEnabled` | `boolean` | Default true |
| `requiresApiKey` | `boolean` | |
| `region` | `varchar` | e.g., `"Global"`, `"US"`, `"EU"` |

**`food_database_api_history`** — Per-lookup performance log:

| Column | Type | Notes |
|--------|------|-------|
| `id` | `serial` | Primary key |
| `searchSessionId` | `varchar` | Groups all API calls for one product lookup |
| `apiName` | `varchar` | Which database was queried |
| `queryInput` | `text` | Barcode or text |
| `responseTimeMs` | `integer` | |
| `statusCode` | `integer` | HTTP response code |
| `resultFound` | `boolean` | |
| `errorMessage` | `text` | Nullable |
| `createdAt` | `timestamp` | Auto |

---

### 2.10 Entity Relationship Summary

```
users (1) ──< search_history (many)
users (1) ──── user_onboarding (1)   [unique, cascade]
users (1) ──< diary_entries (many)   [cascade]
users (1) ──< calendar_entries (many) [cascade]
users (1) ──< weight_entries (many)  [cascade]
users (1) ──< saved_recipes (many)
users (1) ──< notifications (many)
users (1) ──< user_settings (many)
users (1) ──< prompt_history (many)  [via userId]
calendar_entries (1) ──< schedule_gen_history (many)
```

---

## 3. Business Logic Summary

### 3.1 Authentication Flow

1. **Registration**
   - Client `POST /api/auth/register` with user details.
   - Server validates uniqueness (username + emailHash).
   - Password hashed with **bcrypt** (12 salt rounds).
   - PII fields (`firstName`, `lastName`, `email`) encrypted with **AES-256-CBC** before DB storage.
   - Email verification token generated and sent via **SendGrid / Nodemailer**.
   - Session created immediately (user is logged in after registration).
   - All admin users receive an in-app notification about the new registration.

2. **Login**
   - Client `POST /api/auth/login`.
   - Server decrypts stored email, verifies bcrypt password hash.
   - On success: `express-session` session created, stored in PostgreSQL (`session` table).
   - Session duration: 24 hours default, 10 years if `keepLoggedIn: true`.

3. **Session Validation**
   - Every authenticated request requires a valid session cookie.
   - `GET /api/auth/me` is the standard "check who's logged in" call.
   - **Flutter implication:** Use a cookie jar (`dio` with cookie manager or `http` with cookie store). Alternatively, request a JWT-based alternative endpoint from the server.

4. **Account Types & Access Control**
   - `Regular` — Standard user, free features.
   - `Paid` — Unlocks recipe saving, advanced schedule features.
   - `Admin` — Full access including admin panel, user management, AI config.

5. **Password Reset**
   - Request `POST /api/auth/forgot-password` → email sent with token.
   - Submit `POST /api/auth/reset-password` with token + new password.

---

### 3.2 Product Lookup & AI Analysis Pipeline

This is the core feature of the app. Every search goes through this pipeline:

```
User Input (barcode or text)
        │
        ▼
  isBarcode() check (regex: 6–18 digits)
        │
   ┌────┴────┐
 Barcode    Text
   │          │
   ▼          ▼
Cascading   AI Keyword
  Lookup    Optimization
   │          │
   ▼          ▼
15+ External  AI Product
  Databases   Generation
   │          │
   └────┬─────┘
        ▼
  Product Data Found?
        │
   ┌────┴────┐
  No        Yes
   │          │
   ▼          ▼
404 +      AI Analysis Pipeline:
Manual     1. Generate missing ingredients (if absent)
Entry      2. Ingredient categorization (ultra/processed/minimal)
Form       3. Processing score (0–10)
           4. Glycemic Index + Load estimation
           5. NutriBot insight (conversational summary)
           6. Fun facts
           7. Nutrition spotlight
           8. Production process analysis
           9. Carbon footprint estimation
                │
                ▼
         Save to `products` table
         Save to `search_history`
         Return to client
```

**Cascading Database Order (barcode lookup):**
1. Edamam
2. OpenFoodFacts (Primary)
3. Agri-food Data
4. USDA FoodData Central
5. FoodDB.ca
6. USDA FDC (alternate endpoint)
7. OpenNutrition
8. Nutritionix
9. Spoonacular
10. API Ninjas
11. EFSA (European Food Safety Authority)
12. Health Canada
13. Barcode Spider
14. EAN Search
15. UPC Database
16. Leda
17. Voedingscentrum (Dutch)
18. Kenniscentrum

**Processing Score Scale:**
| Score | Label |
|-------|-------|
| 0–2 | Minimally Processed (🟢) |
| 3–5 | Processed (🟡) |
| 6–8 | Highly Processed (🟠) |
| 9–10 | Ultra-Processed (🔴) |

---

### 3.3 NutriBot Chat AI

- Endpoint: `POST /api/nutribot/chat`
- Model: Configurable — defaults to OpenAI GPT-4o-mini (admin-configurable).
- **Personalization**: The user's onboarding profile (dietary preferences, health goals, allergies, medical conditions) is injected into the system prompt — **PII excluded**.
- **History context**: Recent diary entries and product searches are optionally included if the user's message references personal eating history.
- **Multilingual**: Detects user language; responds in English, Spanish, French, German, Dutch, Chinese, or Japanese.
- **Reporting**: Users can flag NutriBot responses via `POST /api/nutribot/report`.

---

### 3.4 AI Provider System

The app supports multiple AI backends, configurable by admin:

| Provider | Models Available |
|----------|----------------|
| **OpenAI** | gpt-4o, gpt-4o-mini, gpt-4-turbo, gpt-3.5-turbo |
| **Anthropic** | claude-sonnet-4, claude-3-7-sonnet, claude-3-5-sonnet |
| **Google Gemini** | gemini-2.5-pro, gemini-2.5-flash, gemini-1.5-flash |
| **OpenRouter** | deepseek/deepseek-r1:free, mistralai/mistral-small, llama-3.1-8b |

Priority: User setting → Admin default → Hardcoded fallback (OpenAI gpt-4o).

All AI calls are logged to `prompt_history` with token counts and response times for cost tracking.

---

### 3.5 Account & Subscription Logic

- Account types stored in `users.accountType`.
- No Stripe integration found in core routes; upgrade path uses `PUT /api/auth/account-type`.
- Admin panel (`admin-subscription-management`) shows plan tiers: Free, Pro, Enterprise.
- **Paid-gated features**: Recipe saving, advanced schedule generation, extended history.
- **URL parameter system**: URLs are automatically suffixed based on account type (`?paiduser=true`, `?regularuser=true`, `?adminuser=true`) for analytics/ad targeting.

---

### 3.6 Data Security

| Concern | Implementation |
|---------|---------------|
| Passwords | bcrypt, 12 salt rounds |
| PII (name, email) | AES-256-CBC encryption at rest |
| Email uniqueness | SHA-256 hash stored separately |
| Sessions | PostgreSQL-backed `express-session` |
| Password reset | Secure time-limited tokens |
| GDPR | Consent Management Platform (CMP) integrated |

---

### 3.7 Voice Search

- Endpoint: `POST /api/voice/transcribe` (multipart audio file)
- Powered by **AssemblyAI**
- Transcribed text is passed into the standard product search flow

---

## 4. UI / Screen Inventory

### 4.1 Public / Auth Screens

| Screen | Route | Key Features |
|--------|-------|--------------|
| **Marketing / Landing** | `/marketing` | App features showcase, CTA to sign up |
| **Authentication** | `/auth` | Sign In tab, Register tab, password strength meter, timezone/language selection |
| **Forgot Password** | `/forgot-password` | Email input, sends reset link |
| **Reset Password** | `/reset-password` | Token-validated new password form |
| **Email Verification** | `/verify-email` | Confirms email via token from URL |

---

### 4.2 Onboarding Flow

| Screen | Route | Key Features |
|--------|-------|--------------|
| **Onboarding** | `/onboarding` | Multi-step wizard: age/gender/height/weight → activity level → dietary preferences → allergies/medical conditions → health goals → macro targets → max processing score |

---

### 4.3 Core App Screens (Authenticated)

| Screen | Route | Key Features |
|--------|-------|--------------|
| **Product Lookup** | `/` or `/scan` | Barcode scanner (ZXing), text search, voice search, manual entry fallback, product results with all AI insights, NutriBot chat panel, section visibility toggles |
| **Nutri Dashboard** | `/nutri-dashboard` | Daily calorie ring, macro breakdown, food processing score trend, weight tracker widget, quick-scan button, recent searches, schedule overview |
| **Nutri Diary** | `/nutri-diary` | Date picker, meal type sections (breakfast/lunch/dinner/snacks), add entry via barcode or search, macro totals per meal, daily summary bar |
| **Nutri Profile** | `/nutri-profile` | Edit personal stats (height, weight, age), edit nutrition goals (calories, macro percentages, max processing score), health conditions & allergies |
| **Recipes** | `/recipes` | Search bar, filters (cuisine, difficulty, time, calories), recipe cards with images, save to favorites (Paid users), add to calendar |
| **Saved Recipes** | `/saved-recipes` | Grid of user's bookmarked recipes, remove option |
| **Notifications** | `/notifications` | List of all notifications, mark as read, delete, unread count badge |
| **Settings** | `/settings` | AI provider selector, barcode scanner engine toggle, camera settings, notification preferences, language selector, account management |

---

### 4.4 Product Results Display

When a product is found, these sections are shown (each individually toggleable):

| Section | Content |
|---------|---------|
| **Product Header** | Name, brand, image, barcode, data source badge |
| **Processing Score** | Color-coded 0–10 ring with explanation |
| **Ingredient Categories** | Ultra-processed / Processed / Minimal chips |
| **Processing Analysis** | Detailed AI text analysis |
| **Nutrition Facts** | Standard nutrition label format |
| **Nutrition Spotlight** | AI spotlight on notable nutrients |
| **Glycemic Impact** | GI + GL with explanation |
| **Fun Facts & Insights** | AI-generated interesting facts |
| **NutriBot AI Insight** | Conversational product summary |
| **Carbon Footprint Meter** | kg CO2 estimate with gauge |
| **Production Process** | How the product is made |
| **NutriBot Chat** | Full chat interface for follow-up questions |

---

### 4.5 Admin Screens (Admin account type only)

| Screen | Route | Key Features |
|--------|-------|--------------|
| **Admin Panel** | `/admin` | Tabbed interface: Overview, Users, Products, Settings, Speech, Rewards, Releases, Debug |
| → Overview Tab | | User count, search stats, system health |
| → Users Tab | | User list, change account type, view profile |
| → Products Tab | | Browse product database, edit entries |
| → Settings Tab | | AI provider config, model selection, temperature, system prompts, enable/disable external databases, re-order cascade priority |
| → Releases Tab | | Create/view version release notes |
| → Debug Tab | | AI test panel, prompt history log, API call history |
| **Admin Search History** | `/admin/search-history` | Full search log with filters, export to CSV |
| **Admin Product Database** | `/admin/product-database` | View/edit local product records, bulk CSV upload for FoodData Central |

---

### 4.6 Informational / Legal Screens

| Screen | Route |
|--------|-------|
| About | `/about` |
| Features | `/features` |
| Help / FAQ | `/help` |
| Contact | `/contact` |
| Privacy Policy | `/privacy` |
| Terms of Service | `/terms` |
| Copyright | `/copyright` |
| Blog | `/blog` |
| Blog Post | `/blog/:slug` |

---

### 4.7 Key Components to Rebuild in Flutter

| Component | Flutter Equivalent Approach |
|-----------|----------------------------|
| **Barcode Scanner** | `mobile_scanner` package (uses MLKit/ZXing natively) |
| **NutriBot Chat** | `ListView` + `TextEditingController` + streaming API calls |
| **Nutrition Facts Label** | Custom `CustomPainter` or structured `Column` layout |
| **Processing Score Ring** | `CircularProgressIndicator` or `fl_chart` pie chart |
| **Carbon Footprint Meter** | Custom `CustomPainter` gauge |
| **Dark/Light Theme** | `ThemeData` with `ThemeMode.system` |
| **Multi-language** | `flutter_localizations` + `intl` package |
| **Session Auth** | `dio` with `CookieManager` (`dio_cookie_manager` package) |
| **Voice Search** | `speech_to_text` package |
| **Onboarding Wizard** | `PageView` with step indicators |
| **Image Loading** | `cached_network_image` package |
| **State Management** | Recommended: `riverpod` or `bloc` (mirrors React Query patterns) |
| **Local Storage** | `shared_preferences` (mirrors localStorage usage) |
| **Push Notifications** | `firebase_messaging` (requires adding FCM to backend) |

---

### 4.8 Supported Languages

The app currently supports 7 languages for AI responses and UI:

| Code | Language |
|------|----------|
| `en` | English |
| `es` | Spanish |
| `fr` | French |
| `de` | German |
| `nl` | Dutch |
| `zh` | Chinese |
| `ja` | Japanese |

---

*End of Flutter Export Guide*
