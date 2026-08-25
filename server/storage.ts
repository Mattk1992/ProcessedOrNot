import { 
  users, 
  type User, 
  type InsertUser, 
  type RegisterUser,
  type LoginUser,
  products, 
  type Product, 
  type InsertProduct,
  searchHistory,
  type SearchHistory,
  type InsertSearchHistory,
  adminSettings,
  type AdminSetting,
  type InsertAdminSetting,
  userSettings,
  type UserSetting,
  type InsertUserSetting,
  media,
  type Media,
  type InsertMedia,
  notifications,
  type Notification,
  type InsertNotification,
  blogPosts,
  type BlogPost,
  type InsertBlogPost,
  diaryEntries,
  type DiaryEntry,
  type InsertDiaryEntry,
  userGoals,
  type UserGoals,
  type InsertUserGoals,
  userProfiles,
  type UserProfile,
  type InsertUserProfile,
  weightEntries,
  type WeightEntry,
  type InsertWeightEntry,
  dataChangeRequests,
  type DataChangeRequest,
  type InsertDataChangeRequest,
  productDatabases,
  type ProductDatabase,
  type InsertProductDatabase,
  deviceIdentifiers,
  type DeviceIdentifier,
  type InsertDeviceIdentifier,
  foodDatabaseApiHistory,
  type FoodDatabaseApiHistory,
  type InsertFoodDatabaseApiHistory,
  cameraSettings,
  type CameraSettings,
  type InsertCameraSettings,
  userCameraSettings,
  type UserCameraSettings,
  type InsertUserCameraSettings,
  menuItems,
  type MenuItem,
  type InsertMenuItem,
  websiteSettings,
  type WebsiteSettings,
  type InsertWebsiteSettings,
  speechSettings,
  type SpeechSettings,
  type InsertSpeechSettings,
  userOnboarding,
  type UserOnboarding,
  type InsertUserOnboarding,
  userWeightEntries,
  type UserWeightEntry,
  type InsertUserWeightEntry,
  rewardingSystemSettings,
  type RewardingSystemSettings,
  type InsertRewardingSystemSettings,
  calendarEntries,
  type CalendarEntry,
  type InsertCalendarEntry,
  foodDataCentralBrandedFoods,
  type FoodDataCentralBrandedFood,
  type InsertFoodDataCentralBrandedFood,
  scheduleGenHistory,
  type ScheduleGenHistory,
  type InsertScheduleGenHistory,
  releases,
  type Release,
  type InsertRelease,
  aiConfiguration,
  type AiConfiguration,
  type InsertAiConfiguration,
  userMealTimes,
  type UserMealTimes,
  type InsertUserMealTimes,
  promptHistory,
  type PromptHistory,
  type InsertPromptHistory,
  recipeSearchHistory,
  type RecipeSearchHistory,
  type InsertRecipeSearchHistory,
  savedRecipes,
  type SavedRecipe,
  type InsertSavedRecipe,
  recipes,
  type Recipe,
  type InsertRecipe
} from "@shared/schema";
import { db } from "./db";
import { eq, desc, sql, or, and, isNull, isNotNull } from "drizzle-orm";
import { hashPassword, verifyPassword, generateEmailVerificationToken, generatePasswordResetToken, sanitizeUser, generateSearchId } from "./lib/auth";
import { encryptPII, decryptPII, encryptEmail, decryptEmail, hashForSearch, encryptSearchData, decryptSearchData } from "./lib/encryption";

export interface IStorage {
  // User authentication methods
  getUserById(id: number): Promise<User | undefined>;
  // Legacy route alias retained for compatibility.
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByUsernameOrEmail(usernameOrEmail: string): Promise<User | undefined>;
  createUser(user: RegisterUser): Promise<User>;
  updateUser(id: number, updates: Partial<InsertUser>): Promise<User | undefined>;
  verifyUserCredentials(username: string, password: string): Promise<User | null>;
  changePassword(userId: number, currentPassword: string, newPassword: string): Promise<boolean>;
  
  // Password reset methods
  setPasswordResetToken(email: string, token: string): Promise<boolean>;
  getUserByPasswordResetToken(token: string): Promise<User | undefined>;
  resetPassword(token: string, newPassword: string): Promise<boolean>;
  
  // Email verification methods
  verifyEmail(token: string): Promise<boolean>;
  
  // Account type management methods
  updateUserAccountType(userId: number, accountType: string): Promise<User | undefined>;
  getUsersByAccountType(accountType: string): Promise<User[]>;
  getAllUsers(): Promise<User[]>;
  getAdminStats(): Promise<{
    totalUsers: number;
    adminUsers: number;
    regularUsers: number;
    verifiedUsers: number;
    totalProducts: number;
    recentRegistrations: number;
  }>;

  // Food Database API History
  saveFoodDatabaseApiHistory(apiHistory: InsertFoodDatabaseApiHistory): Promise<FoodDatabaseApiHistory>;
  getFoodDatabaseApiHistory(searchSessionId: string): Promise<FoodDatabaseApiHistory[]>;
  getFoodDatabaseApiHistoryByBarcode(barcode: string, limit?: number): Promise<FoodDatabaseApiHistory[]>;
  getApiPerformanceStats(apiName?: string, days?: number): Promise<{
    totalCalls: number;
    successRate: number;
    averageResponseTime: number;
    dataFoundRate: number;
  }>;
  
  // Product storage methods
  getProductByBarcode(barcode: string): Promise<Product | undefined>;
  createProduct(product: InsertProduct): Promise<Product>;
  updateProduct(barcode: string, product: Partial<InsertProduct>): Promise<Product | undefined>;
  updateProductWithAIInsights(barcode: string, insights: {
    nutriBotInsight?: string;
    funFacts?: string;
    nutritionSpotlight?: string;
    ingredientsList?: any;
    glycemicImpact?: string;
    nutritionFact?: string;
    processingAnalysis?: string;
    ingredientCategories?: any;
    carbonFootprint?: number;
    carbonFootprintExplanation?: string;
  }): Promise<Product | undefined>;
  getProductsWithoutGlycemicIndex(): Promise<Product[]>;
  getAllProducts(limit?: number, offset?: number): Promise<Product[]>;
  searchProducts(query: string, limit?: number): Promise<Product[]>;
  deleteProduct(barcode: string): Promise<boolean>;
  getProductCount(): Promise<number>;

  // FoodData Central Branded Foods methods
  getFoodDataCentralBrandedFoodByFdcId(fdcId: number): Promise<FoodDataCentralBrandedFood | undefined>;
  getFoodDataCentralBrandedFoodByGtinUpc(gtinUpc: string): Promise<FoodDataCentralBrandedFood | undefined>;
  createFoodDataCentralBrandedFood(food: InsertFoodDataCentralBrandedFood): Promise<FoodDataCentralBrandedFood>;
  updateFoodDataCentralBrandedFood(fdcId: number, updates: Partial<InsertFoodDataCentralBrandedFood>): Promise<FoodDataCentralBrandedFood | undefined>;
  deleteFoodDataCentralBrandedFood(fdcId: number): Promise<boolean>;
  getAllFoodDataCentralBrandedFoods(): Promise<FoodDataCentralBrandedFood[]>;
  searchFoodDataCentralBrandedFoods(query: string): Promise<FoodDataCentralBrandedFood[]>;
  bulkInsertFoodDataCentralBrandedFoods(foods: InsertFoodDataCentralBrandedFood[]): Promise<FoodDataCentralBrandedFood[]>;
  
  // Search history methods
  createSearchHistory(searchHistory: InsertSearchHistory): Promise<SearchHistory>;
  getSearchHistoryBySearchId(searchId: string): Promise<SearchHistory | undefined>;
  getSearchHistoryById(historyId: number, userId: number): Promise<SearchHistory | undefined>;
  getSearchHistoryByInput(searchInput: string): Promise<SearchHistory | undefined>;
  getAllSearchHistory(): Promise<SearchHistory[]>;
  getRecentSearchHistory(limit?: number): Promise<SearchHistory[]>;
  getUserSearchHistory(userId: number, limit?: number): Promise<SearchHistory[]>;
  createSearchHistoryWithResult(searchInput: string, searchInputType: string, product?: Product | null, error?: string, lookupSource?: string): Promise<SearchHistory>;
  updateSearchHistoryWithAIInsights(searchId: string, insights: {
    nutriBotInsight?: string;
    funFacts?: string;
    nutritionSpotlight?: string;
    ingredientsList?: any;
    glycemicImpact?: string;
    nutritionFact?: string;
    processingAnalysis?: string;
    ingredientCategories?: any;
  }): Promise<SearchHistory | undefined>;
  updateSearchHistoryWithCarbonFootprint(barcode: string, carbonData: {
    carbonFootprint: number;
    carbonFootprintExplanation: string;
  }): Promise<boolean>;
  clearAllSearchHistory(): Promise<void>;

  // Admin settings methods
  getAdminSetting(settingKey: string): Promise<AdminSetting | undefined>;
  getAllAdminSettings(): Promise<AdminSetting[]>;
  getAdminSettingsByCategory(category: string): Promise<AdminSetting[]>;
  createAdminSetting(setting: InsertAdminSetting): Promise<AdminSetting>;
  updateAdminSetting(settingKey: string, settingValue: string): Promise<AdminSetting | undefined>;
  deleteAdminSetting(settingKey: string): Promise<boolean>;
  initializeDefaultSettings(): Promise<void>;

  // User settings methods
  getUserSetting(userId: number, settingKey: string): Promise<UserSetting | undefined>;
  getUserSettings(userId: number): Promise<UserSetting[]>;
  createUserSetting(setting: InsertUserSetting): Promise<UserSetting>;
  updateUserSetting(userId: number, settingKey: string, settingValue: string): Promise<UserSetting | undefined>;
  deleteUserSetting(userId: number, settingKey: string): Promise<boolean>;
  upsertUserSetting(userId: number, settingKey: string, settingValue: string): Promise<UserSetting>;

  // Media storage methods
  getMediaById(id: number): Promise<Media | undefined>;
  getMediaByFilename(filename: string): Promise<Media | undefined>;
  createMedia(media: InsertMedia): Promise<Media>;
  updateMedia(id: number, updates: Partial<InsertMedia>): Promise<Media | undefined>;
  deleteMedia(id: number): Promise<boolean>;
  getMediaByUser(userId: number): Promise<Media[]>;
  getPublicMedia(): Promise<Media[]>;
  getMediaByType(mediaType: string): Promise<Media[]>;
  getMediaByTags(tags: string[]): Promise<Media[]>;

  // Notification methods
  getNotificationById(id: number): Promise<Notification | undefined>;
  getNotificationsByUser(userId: number): Promise<Notification[]>;
  getUnreadNotificationsByUser(userId: number): Promise<Notification[]>;
  getUnreadNotificationCount(userId: number): Promise<number>;
  createNotification(notification: InsertNotification): Promise<Notification>;
  markNotificationAsRead(id: number): Promise<Notification | undefined>;
  markNotificationAsUnread(id: number): Promise<Notification | undefined>;
  markAllNotificationsAsRead(userId: number): Promise<void>;
  archiveNotification(id: number): Promise<Notification | undefined>;
  deleteNotification(id: number): Promise<boolean>;
  deleteAllNotifications(userId: number): Promise<void>;

  // Blog post methods
  getBlogPostById(id: number): Promise<BlogPost | undefined>;
  getBlogPostBySlug(slug: string): Promise<BlogPost | undefined>;
  getAllBlogPosts(): Promise<BlogPost[]>;
  getPublishedBlogPosts(): Promise<BlogPost[]>;
  getBlogPostsByAuthor(authorId: number): Promise<BlogPost[]>;
  getBlogPostsByTag(tag: string): Promise<BlogPost[]>;
  createBlogPost(blogPost: InsertBlogPost): Promise<BlogPost>;
  updateBlogPost(id: number, updates: Partial<InsertBlogPost>): Promise<BlogPost | undefined>;
  deleteBlogPost(id: number): Promise<boolean>;
  incrementViewCount(id: number): Promise<void>;
  searchBlogPosts(query: string): Promise<BlogPost[]>;

  // Nutrition tracking methods
  // Diary entries
  createDiaryEntry(entry: InsertDiaryEntry): Promise<DiaryEntry>;
  updateDiaryEntry(id: number, updates: Partial<InsertDiaryEntry>): Promise<DiaryEntry | undefined>;
  deleteDiaryEntry(id: number, userId?: number): Promise<boolean>;
  getDiaryEntriesByUser(userId: number): Promise<DiaryEntry[]>;
  getDiaryEntriesByUserAndDate(userId: number, date: string): Promise<DiaryEntry[]>;
  getRecentDiaryEntries(userId: number, limit: number): Promise<DiaryEntry[]>;
  getDiaryEntries(userId: number, date?: string, limit?: number): Promise<DiaryEntry[]>;
  
  // Data change requests
  createDataChangeRequest(request: InsertDataChangeRequest): Promise<DataChangeRequest>;
  getDataChangeRequestsByUser(userId: number): Promise<DataChangeRequest[]>;
  getAllDataChangeRequests(): Promise<DataChangeRequest[]>;
  getDataChangeRequestsByStatus(status: string): Promise<DataChangeRequest[]>;
  getDataChangeRequestById(id: number): Promise<DataChangeRequest | undefined>;
  updateDataChangeRequest(id: number, updates: Partial<InsertDataChangeRequest>): Promise<DataChangeRequest | undefined>;
  approveDataChangeRequest(id: number, reviewedBy: number, reviewComments?: string): Promise<DataChangeRequest | undefined>;
  rejectDataChangeRequest(id: number, reviewedBy: number, reviewComments?: string): Promise<DataChangeRequest | undefined>;

  // User goals
  createUserGoals(goals: InsertUserGoals): Promise<UserGoals>;
  updateUserGoals(userId: number, updates: Partial<InsertUserGoals>): Promise<UserGoals | undefined>;
  getUserGoals(userId: number): Promise<UserGoals | undefined>;

  // User profiles
  createUserProfile(profile: InsertUserProfile): Promise<UserProfile>;
  updateUserProfile(userId: number, updates: Partial<InsertUserProfile>): Promise<UserProfile | undefined>;
  getUserProfile(userId: number): Promise<UserProfile | undefined>;

  // Weight entries
  createWeightEntry(entry: InsertUserWeightEntry): Promise<UserWeightEntry>;
  getWeightEntriesByUser(userId: number): Promise<UserWeightEntry[]>;
  getRecentWeightEntries(userId: number, limit: number): Promise<UserWeightEntry[]>;

  // Nutrition analytics
  getDailyNutritionProgress(userId: number, date: string): Promise<{
    calories: number;
    fat: number;
    carbs: number;
    proteins: number;
    salt: number;
    fiber: number;
    averageProcessingScore: number;
    entriesCount: number;
  }>;
  getDailyNutritionStats(userId: number, date: string): Promise<{
    totalCalories: number;
    totalFat: number;
    totalCarbs: number;
    totalProteins: number;
    totalSalt: number;
    totalFiber: number;
    entriesCount: number;
    averageProcessingScore: number;
  }>;

  // Product Database Management methods
  getAllProductDatabases(): Promise<ProductDatabase[]>;
  getProductDatabaseById(id: number): Promise<ProductDatabase | undefined>;
  getProductDatabaseByName(databaseName: string): Promise<ProductDatabase | undefined>;
  createProductDatabase(database: InsertProductDatabase): Promise<ProductDatabase>;
  updateProductDatabase(id: number, updates: Partial<InsertProductDatabase>): Promise<ProductDatabase | undefined>;
  deleteProductDatabase(id: number): Promise<boolean>;
  reorderProductDatabases(databases: Array<{ id: number; priority: number }>): Promise<ProductDatabase[]>;
  testProductDatabase(id: number, testBarcode: string): Promise<any>;
  testAllProductDatabases(testBarcode: string): Promise<any[]>;
  initializeDefaultProductDatabases(): Promise<ProductDatabase[]>;
  
  // Helper methods for data change requests
  getAdminUsers(): Promise<User[]>;
  updateProductByBarcode(barcode: string, updates: Partial<InsertProduct>): Promise<Product | undefined>;

  // Device Identifier methods
  logDeviceIdentifier(deviceData: any): Promise<DeviceIdentifier>;
  getDeviceIdentifierByHash(identifierHash: string): Promise<DeviceIdentifier | undefined>;
  updateDeviceLastSeen(identifierHash: string): Promise<void>;
  getDeviceAnalytics(): Promise<any>;

  // Camera Settings methods (admin-only)
  getCameraSettings(): Promise<CameraSettings>;
  updateCameraSettings(settings: Partial<InsertCameraSettings>): Promise<CameraSettings>;
  resetCameraSettingsToDefaults(): Promise<CameraSettings>;

  // User Camera Settings methods
  getUserCameraSettings(userId: number): Promise<UserCameraSettings>;
  updateUserCameraSettings(userId: number, settings: Partial<InsertUserCameraSettings>): Promise<UserCameraSettings>;
  createUserCameraSettings(userId: number, settings?: Partial<InsertUserCameraSettings>): Promise<UserCameraSettings>;
  resetUserCameraSettingsToDefaults(userId: number): Promise<UserCameraSettings>;

  // Menu Items methods
  getAllMenuItems(): Promise<MenuItem[]>;
  getMenuItemById(id: number): Promise<MenuItem | undefined>;
  createMenuItem(item: InsertMenuItem): Promise<MenuItem>;
  updateMenuItem(id: number, updates: Partial<InsertMenuItem>): Promise<MenuItem | undefined>;
  deleteMenuItem(id: number): Promise<void>;
  reorderMenuItems(items: { id: number; order: number }[]): Promise<MenuItem[]>;

  // Website Settings methods
  getWebsiteSettings(): Promise<WebsiteSettings>;
  updateWebsiteSettings(settings: Partial<InsertWebsiteSettings>): Promise<WebsiteSettings>;

  // Speech Settings methods
  getSpeechSettings(): Promise<SpeechSettings>;
  updateSpeechSettings(settings: Partial<InsertSpeechSettings>): Promise<SpeechSettings>;
  resetSpeechSettingsToDefaults(): Promise<SpeechSettings>;
  
  // User onboarding methods
  getUserOnboarding(userId: number): Promise<UserOnboarding | undefined>;
  createUserOnboarding(onboarding: InsertUserOnboarding): Promise<UserOnboarding>;
  updateUserOnboarding(userId: number, onboarding: Partial<InsertUserOnboarding>): Promise<UserOnboarding | undefined>;
  markOnboardingComplete(userId: number): Promise<boolean>;

  // Rewarding System Settings methods
  getRewardingSystemSettings(): Promise<RewardingSystemSettings>;
  updateRewardingSystemSettings(settings: Partial<InsertRewardingSystemSettings>): Promise<RewardingSystemSettings>;
  initializeDefaultRewardingSystemSettings(): Promise<RewardingSystemSettings>;

  // Release management methods
  getAllReleases(): Promise<Release[]>;
  getPublishedReleases(): Promise<Release[]>;
  getFeaturedReleases(): Promise<Release[]>;
  getReleaseById(id: number): Promise<Release | undefined>;
  getReleaseByVersion(version: string): Promise<Release | undefined>;
  getRecentReleases(limit: number): Promise<Release[]>;
  createRelease(release: InsertRelease): Promise<Release>;
  updateRelease(id: number, updates: Partial<InsertRelease>): Promise<Release | undefined>;
  deleteRelease(id: number): Promise<boolean>;
  publishRelease(id: number, publishedBy: number): Promise<Release | undefined>;
  unpublishRelease(id: number): Promise<Release | undefined>;
  archiveRelease(id: number): Promise<Release | undefined>;
  getReleasesByType(type: string): Promise<Release[]>;
  getReleasesByPriority(priority: string): Promise<Release[]>;
  markReleaseNotificationSent(id: number): Promise<Release | undefined>;

  // Calendar Entries methods
  createCalendarEntry(entry: InsertCalendarEntry): Promise<CalendarEntry>;
  getCalendarEntriesByUser(userId: number): Promise<CalendarEntry[]>;
  getCalendarEntries(userId: number): Promise<CalendarEntry[]>;
  getCalendarEntriesByUserAndDateRange(userId: number, startDate: string, endDate: string): Promise<CalendarEntry[]>;
  getCalendarEntryById(id: number): Promise<CalendarEntry | undefined>;
  updateCalendarEntry(id: number, updates: Partial<InsertCalendarEntry>): Promise<CalendarEntry | undefined>;
  deleteCalendarEntry(id: number, userId?: number): Promise<boolean>;
  getActiveCalendarEntries(userId: number): Promise<CalendarEntry[]>;

  // Schedule Generation History methods
  createScheduleGenHistory(data: InsertScheduleGenHistory): Promise<ScheduleGenHistory>;

  // AI Configuration methods
  getOrCreateAiConfiguration(): Promise<AiConfiguration>;
  updateAiConfiguration(updates: Partial<InsertAiConfiguration>, updatedBy?: number): Promise<AiConfiguration | undefined>;

  // User Meal Times methods
  getUserMealTimes(userId: number): Promise<UserMealTimes | undefined>;
  createUserMealTimes(mealTimes: InsertUserMealTimes): Promise<UserMealTimes>;
  updateUserMealTimes(userId: number, updates: Partial<InsertUserMealTimes>): Promise<UserMealTimes | undefined>;

  // Prompt History methods
  createPromptHistory(entry: InsertPromptHistory): Promise<PromptHistory>;
  getPromptHistoryByUser(userId: number, limit?: number): Promise<PromptHistory[]>;
  getPromptHistoryByFeature(feature: string, limit?: number): Promise<PromptHistory[]>;
  getPromptHistoryStats(): Promise<{
    totalPrompts: number;
    totalTokensUsed: number;
    avgResponseTime: number;
    modelUsage: Record<string, number>;
    featureUsage: Record<string, number>;
  }>;

  // User Weight Entry methods
  getLatestWeightEntry(userId: number): Promise<UserWeightEntry | undefined>;
  updateWeightEntry(id: number, updates: Partial<InsertUserWeightEntry>, sourceCollection?: string): Promise<UserWeightEntry | undefined>;
  deleteWeightEntry(id: number, userId: number, sourceCollection?: string): Promise<boolean>;
  updateUserCurrentWeight(userId: number, weight: number): Promise<boolean>;

  // Recipe Search History methods
  createRecipeSearchHistory(entry: InsertRecipeSearchHistory): Promise<RecipeSearchHistory>;
  getRecipeSearchHistoryByUser(userId: number, limit?: number): Promise<RecipeSearchHistory[]>;
  getRecipeSearchHistoryById(id: number): Promise<RecipeSearchHistory | undefined>;
  deleteRecipeSearchHistory(id: number, userId?: number): Promise<boolean>;
  getRecentRecipeSearchHistory(userId: number, limit: number): Promise<RecipeSearchHistory[]>;

  // Recipe cache methods used by the recipe search routes.
  saveRecipeToDatabase(recipeData: InsertRecipe): Promise<Recipe>;

  // Saved Recipes methods
  saveRecipe(savedRecipe: InsertSavedRecipe): Promise<SavedRecipe>;
  getSavedRecipesByUser(userId: number): Promise<SavedRecipe[]>;
  getSavedRecipeById(id: number, userId: number): Promise<SavedRecipe | undefined>;
  updateSavedRecipe(id: number, userId: number, updates: Partial<InsertSavedRecipe>): Promise<SavedRecipe | undefined>;
  deleteSavedRecipe(id: number, userId: number): Promise<boolean>;
  isRecipeSaved(userId: number, recipeId: string): Promise<boolean>;
  getSavedRecipeByUserAndRecipeId(userId: number, recipeId: string): Promise<SavedRecipe | undefined>;
}

export class DatabaseStorage implements IStorage {
  // Helper method to check if data is encrypted (current format uses 32-char hex IV prefix)
  private isEncrypted(data: string): boolean {
    if (!data || data.length < 32) return false;
    // Check if the first 32 characters are hex (IV format)
    return /^[0-9a-f]{32}/i.test(data);
  }

  // Helper method to decrypt user data for display
  private decryptUserData(user: any): User {
    if (!user) return user;
    
    try {
      // Handle email decryption
      let decryptedEmail = user.email;
      if (user.email && this.isEncrypted(user.email)) {
        const decrypted = decryptEmail(user.email);
        if (decrypted) {
          decryptedEmail = decrypted;
        } else {
          console.warn(`Failed to decrypt email for user ${user.id}, using original`);
          // If decryption fails, treat as plain text
          decryptedEmail = user.email;
        }
      }

      // Handle firstName decryption  
      let decryptedFirstName = user.firstName;
      if (user.firstName && this.isEncrypted(user.firstName)) {
        const decrypted = decryptPII(user.firstName);
        if (decrypted) {
          decryptedFirstName = decrypted;
        } else {
          console.warn(`Failed to decrypt firstName for user ${user.id}, using original`);
          decryptedFirstName = user.firstName;
        }
      }

      // Handle lastName decryption
      let decryptedLastName = user.lastName;
      if (user.lastName && this.isEncrypted(user.lastName)) {
        const decrypted = decryptPII(user.lastName);
        if (decrypted) {
          decryptedLastName = decrypted;
        } else {
          console.warn(`Failed to decrypt lastName for user ${user.id}, using original`);
          decryptedLastName = user.lastName;
        }
      }

      return {
        ...user,
        email: decryptedEmail,
        firstName: decryptedFirstName,
        lastName: decryptedLastName,
      };
    } catch (error) {
      console.error('Error decrypting user data:', error);
      // Return user with original data if decryption fails completely
      return {
        ...user,
        email: user.email || `user${user.id}@example.com`,
        firstName: user.firstName || `User${user.id}`,
        lastName: user.lastName || `LastName${user.id}`,
      };
    }
  }

  // User authentication methods
  async getUserById(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user ? this.decryptUserData(user) : undefined;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user ? this.decryptUserData(user) : undefined;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const emailHash = hashForSearch(email);
    const [user] = await db.select().from(users).where(eq(users.emailHash, emailHash));
    return user ? this.decryptUserData(user) : undefined;
  }

  async getUserByUsernameOrEmail(usernameOrEmail: string): Promise<User | undefined> {
    // Try by username first
    let [user] = await db.select().from(users).where(eq(users.username, usernameOrEmail));
    
    // If not found, try by email hash
    if (!user && usernameOrEmail.includes('@')) {
      const emailHash = hashForSearch(usernameOrEmail);
      [user] = await db.select().from(users).where(eq(users.emailHash, emailHash));
    }
    
    return user ? this.decryptUserData(user) : undefined;
  }

  async createUser(registerUser: RegisterUser): Promise<User> {
    const hashedPassword = await hashPassword(registerUser.password);
    const emailVerificationToken = generateEmailVerificationToken();
    
    // Encrypt sensitive user data
    const encryptedEmail = encryptEmail(registerUser.email);
    const emailHash = hashForSearch(registerUser.email);
    const encryptedFirstName = encryptPII(registerUser.firstName);
    const encryptedLastName = encryptPII(registerUser.lastName);
    
    const [user] = await db
      .insert(users)
      .values({
        username: registerUser.username,
        email: encryptedEmail,
        emailHash: emailHash,
        passwordHash: hashedPassword,
        firstName: encryptedFirstName,
        lastName: encryptedLastName,
        emailVerificationToken,
        isEmailVerified: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();
    
    return this.decryptUserData(user);
  }

  async updateUser(id: number, updates: Partial<InsertUser>): Promise<User | undefined> {
    const [user] = await db
      .update(users)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    return user || undefined;
  }

  async verifyUserCredentials(username: string, password: string): Promise<User | null> {
    console.log("Looking up user:", username);
    const user = await this.getUserByUsernameOrEmail(username);
    console.log("User found:", user ? `User ${user.id}` : "None");
    
    if (!user) return null;
    
    console.log("Verifying password hash:", user.passwordHash.substring(0, 20) + "...");
    const isValidPassword = await verifyPassword(password, user.passwordHash);
    console.log("Password valid:", isValidPassword);
    
    if (!isValidPassword) return null;
    
    // Update last login time
    await this.updateUser(user.id, { lastLoginAt: new Date() });
    
    return user;
  }

  async changePassword(userId: number, currentPassword: string, newPassword: string): Promise<boolean> {
    const user = await this.getUserById(userId);
    if (!user) return false;
    
    // Verify current password
    const isValidPassword = await verifyPassword(currentPassword, user.passwordHash);
    if (!isValidPassword) return false;
    
    // Hash new password
    const hashedPassword = await hashPassword(newPassword);
    
    // Update password
    const result = await db
      .update(users)
      .set({
        passwordHash: hashedPassword,
        updatedAt: new Date()
      })
      .where(eq(users.id, userId));
    
    return (result.rowCount ?? 0) > 0;
  }

  // Password reset methods
  async setPasswordResetToken(email: string, token: string): Promise<boolean> {
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour from now
    
    const result = await db
      .update(users)
      .set({ 
        passwordResetToken: token,
        passwordResetExpires: expiresAt,
        updatedAt: new Date()
      })
      .where(eq(users.email, email));
    
    return (result.rowCount ?? 0) > 0;
  }

  async getUserByPasswordResetToken(token: string): Promise<User | undefined> {
    const [user] = await db.select().from(users)
      .where(eq(users.passwordResetToken, token));
    
    if (!user || !user.passwordResetExpires) return undefined;
    
    // Check if token is expired
    if (new Date() > user.passwordResetExpires) return undefined;
    
    return user;
  }

  async resetPassword(token: string, newPassword: string): Promise<boolean> {
    const user = await this.getUserByPasswordResetToken(token);
    if (!user) return false;
    
    const hashedPassword = await hashPassword(newPassword);
    
    const result = await db
      .update(users)
      .set({
        passwordHash: hashedPassword,
        passwordResetToken: null,
        passwordResetExpires: null,
        updatedAt: new Date()
      })
      .where(eq(users.id, user.id));
    
    return (result.rowCount ?? 0) > 0;
  }

  // Email verification methods
  async verifyEmail(token: string): Promise<boolean> {
    const result = await db
      .update(users)
      .set({
        isEmailVerified: true,
        emailVerificationToken: null,
        updatedAt: new Date()
      })
      .where(eq(users.emailVerificationToken, token));
    
    return (result.rowCount ?? 0) > 0;
  }

  // Legacy methods for backwards compatibility
  async getUser(id: number): Promise<User | undefined> {
    return this.getUserById(id);
  }

  // Account type management methods
  async updateUserAccountType(userId: number, accountType: string): Promise<User | undefined> {
    try {
      const [updatedUser] = await db
        .update(users)
        .set({ accountType, updatedAt: new Date() })
        .where(eq(users.id, userId))
        .returning();
      
      return updatedUser ? sanitizeUser(updatedUser) : undefined;
    } catch (error) {
      console.error("Error updating user account type:", error);
      return undefined;
    }
  }

  async getUsersByAccountType(accountType: string): Promise<User[]> {
    try {
      const userList = await db
        .select()
        .from(users)
        .where(eq(users.accountType, accountType))
        .orderBy(users.createdAt);
      
      return userList.map(sanitizeUser);
    } catch (error) {
      console.error("Error fetching users by account type:", error);
      return [];
    }
  }

  async getAllUsers(): Promise<User[]> {
    try {
      const userList = await db
        .select()
        .from(users)
        .orderBy(desc(users.createdAt));
      
      return userList.map(sanitizeUser);
    } catch (error) {
      console.error("Error fetching all users:", error);
      return [];
    }
  }

  async getAdminStats(): Promise<{
    totalUsers: number;
    adminUsers: number;
    regularUsers: number;
    verifiedUsers: number;
    totalProducts: number;
    recentRegistrations: number;
  }> {
    try {
      // Get user counts
      const totalUsersResult = await db.select({ count: sql`count(*)` }).from(users);
      const totalUsers = Number(totalUsersResult[0]?.count) || 0;

      const adminUsersResult = await db.select({ count: sql`count(*)` }).from(users).where(eq(users.accountType, 'Admin'));
      const adminUsers = Number(adminUsersResult[0]?.count) || 0;

      const regularUsersResult = await db.select({ count: sql`count(*)` }).from(users).where(eq(users.accountType, 'Regular'));
      const regularUsers = Number(regularUsersResult[0]?.count) || 0;

      const verifiedUsersResult = await db.select({ count: sql`count(*)` }).from(users).where(eq(users.isEmailVerified, true));
      const verifiedUsers = Number(verifiedUsersResult[0]?.count) || 0;

      // Get product count
      const totalProductsResult = await db.select({ count: sql`count(*)` }).from(products);
      const totalProducts = Number(totalProductsResult[0]?.count) || 0;

      // Get recent registrations (last 7 days)
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      const recentRegistrationsResult = await db.select({ count: sql`count(*)` }).from(users).where(sql`${users.createdAt} >= ${sevenDaysAgo}`);
      const recentRegistrations = Number(recentRegistrationsResult[0]?.count) || 0;

      return {
        totalUsers,
        adminUsers,
        regularUsers,
        verifiedUsers,
        totalProducts,
        recentRegistrations,
      };
    } catch (error) {
      console.error("Error fetching admin stats:", error);
      return {
        totalUsers: 0,
        adminUsers: 0,
        regularUsers: 0,
        verifiedUsers: 0,
        totalProducts: 0,
        recentRegistrations: 0,
      };
    }
  }

  async getProductByBarcode(barcode: string): Promise<Product | undefined> {
    // First try exact barcode match
    const [product] = await db.select().from(products).where(eq(products.barcode, barcode));
    if (product) return product;
    
    // If not found and input looks like a text search, try finding by product name (case-insensitive)
    if (!barcode.match(/^\d+$/) && barcode.length > 0) {
      const nameMatches = await db.select().from(products)
        .where(eq(products.productName, barcode))
        .orderBy(products.id)
        .limit(1);
      const [nameMatch] = nameMatches;
      return nameMatch || undefined;
    }
    
    return undefined;
  }

  async createProduct(insertProduct: InsertProduct): Promise<Product> {
    const productWithTimestamp = {
      ...insertProduct,
      lastUpdated: new Date().toISOString()
    };
    
    const [product] = await db
      .insert(products)
      .values(productWithTimestamp)
      .returning();
    return product;
  }

  async updateProduct(barcode: string, productUpdate: Partial<InsertProduct>): Promise<Product | undefined> {
    const updateData = {
      ...productUpdate,
      lastUpdated: new Date().toISOString()
    };

    const [product] = await db
      .update(products)
      .set(updateData)
      .where(eq(products.barcode, barcode))
      .returning();
    
    return product || undefined;
  }

  async updateProductWithAIInsights(barcode: string, insights: {
    nutriBotInsight?: string;
    funFacts?: string;
    nutritionSpotlight?: string;
    ingredientsList?: any;
    glycemicImpact?: string;
    nutritionFact?: string;
    processingAnalysis?: string;
    ingredientCategories?: any;
    carbonFootprint?: number;
    carbonFootprintExplanation?: string;
  }): Promise<Product | undefined> {
    const updateData = {
      ...insights,
      lastUpdated: new Date().toISOString()
    };

    const [product] = await db
      .update(products)
      .set(updateData)
      .where(eq(products.barcode, barcode))
      .returning();
    
    return product || undefined;
  }

  async getProductsWithoutGlycemicIndex(): Promise<Product[]> {
    return await db
      .select()
      .from(products)
      .where(
        and(
          isNull(products.glycemicIndex),
          isNotNull(products.nutriments)
        )
      )
      .limit(50); // Limit to 50 products to avoid overwhelming the API
  }

  async getAllProducts(limit = 50, offset = 0): Promise<Product[]> {
    return await db.select().from(products)
      .orderBy(desc(products.id))
      .limit(limit)
      .offset(offset);
  }

  async searchProducts(query: string, limit = 50): Promise<Product[]> {
    const searchTerm = `%${query}%`;
    return await db.select().from(products)
      .where(
        or(
          sql`${products.productName} ILIKE ${searchTerm}`,
          sql`${products.brands} ILIKE ${searchTerm}`,
          sql`${products.barcode} ILIKE ${searchTerm}`,
          sql`${products.ingredientsText} ILIKE ${searchTerm}`
        )
      )
      .orderBy(desc(products.id))
      .limit(limit);
  }

  async deleteProduct(barcode: string): Promise<boolean> {
    const result = await db.delete(products).where(eq(products.barcode, barcode));
    return result.rowCount !== null && result.rowCount > 0;
  }

  async getProductCount(): Promise<number> {
    const result = await db.select({ count: sql`count(*)` }).from(products);
    return Number(result[0]?.count || 0);
  }

  // FoodData Central Branded Foods methods
  async getFoodDataCentralBrandedFoodByFdcId(fdcId: number): Promise<FoodDataCentralBrandedFood | undefined> {
    const [food] = await db.select().from(foodDataCentralBrandedFoods).where(eq(foodDataCentralBrandedFoods.fdcId, fdcId));
    return food || undefined;
  }

  async getFoodDataCentralBrandedFoodByGtinUpc(gtinUpc: string): Promise<FoodDataCentralBrandedFood | undefined> {
    const [food] = await db.select().from(foodDataCentralBrandedFoods).where(eq(foodDataCentralBrandedFoods.gtinUpc, gtinUpc));
    return food || undefined;
  }

  async createFoodDataCentralBrandedFood(insertFood: InsertFoodDataCentralBrandedFood): Promise<FoodDataCentralBrandedFood> {
    const foodWithTimestamp = {
      ...insertFood,
      lastUpdated: new Date(),
      updatedAt: new Date()
    };
    
    const [food] = await db
      .insert(foodDataCentralBrandedFoods)
      .values(foodWithTimestamp)
      .returning();
    return food;
  }

  async updateFoodDataCentralBrandedFood(fdcId: number, updates: Partial<InsertFoodDataCentralBrandedFood>): Promise<FoodDataCentralBrandedFood | undefined> {
    const updateData = {
      ...updates,
      lastUpdated: new Date(),
      updatedAt: new Date()
    };

    const [food] = await db
      .update(foodDataCentralBrandedFoods)
      .set(updateData)
      .where(eq(foodDataCentralBrandedFoods.fdcId, fdcId))
      .returning();
    
    return food || undefined;
  }

  async deleteFoodDataCentralBrandedFood(fdcId: number): Promise<boolean> {
    const result = await db
      .delete(foodDataCentralBrandedFoods)
      .where(eq(foodDataCentralBrandedFoods.fdcId, fdcId));
    return (result.rowCount ?? 0) > 0;
  }

  async getAllFoodDataCentralBrandedFoods(): Promise<FoodDataCentralBrandedFood[]> {
    return await db
      .select()
      .from(foodDataCentralBrandedFoods)
      .orderBy(foodDataCentralBrandedFoods.id);
  }

  async searchFoodDataCentralBrandedFoods(query: string): Promise<FoodDataCentralBrandedFood[]> {
    return await db
      .select()
      .from(foodDataCentralBrandedFoods)
      .where(
        or(
          sql`${foodDataCentralBrandedFoods.description} ILIKE ${`%${query}%`}`,
          sql`${foodDataCentralBrandedFoods.brandOwner} ILIKE ${`%${query}%`}`,
          sql`${foodDataCentralBrandedFoods.brandName} ILIKE ${`%${query}%`}`,
          sql`${foodDataCentralBrandedFoods.gtinUpc} = ${query}`
        )
      )
      .limit(50);
  }

  async bulkInsertFoodDataCentralBrandedFoods(foods: InsertFoodDataCentralBrandedFood[]): Promise<FoodDataCentralBrandedFood[]> {
    if (foods.length === 0) return [];
    
    const foodsWithTimestamp = foods.map(food => ({
      ...food,
      lastUpdated: new Date(),
      updatedAt: new Date()
    }));
    
    const insertedFoods = await db
      .insert(foodDataCentralBrandedFoods)
      .values(foodsWithTimestamp)
      .returning();
    
    return insertedFoods;
  }

  // Search history methods
  async createSearchHistory(insertSearchHistory: InsertSearchHistory): Promise<SearchHistory> {
    const [searchRecord] = await db
      .insert(searchHistory)
      .values(insertSearchHistory)
      .returning();
    return searchRecord;
  }

  async getSearchHistoryBySearchId(searchId: string): Promise<SearchHistory | undefined> {
    const [searchRecord] = await db
      .select()
      .from(searchHistory)
      .where(eq(searchHistory.searchId, searchId));
    return searchRecord || undefined;
  }

  async getSearchHistoryById(historyId: number, userId: number): Promise<SearchHistory | undefined> {
    const [searchRecord] = await db
      .select()
      .from(searchHistory)
      .where(and(
        eq(searchHistory.id, historyId),
        eq(searchHistory.userId, userId)
      ));
    
    if (!searchRecord) return undefined;
    
    // Decrypt for return
    return {
      ...searchRecord,
      searchInput: decryptSearchData(searchRecord.searchInput)
    };
  }

  async getSearchHistoryByInput(searchInput: string): Promise<SearchHistory | undefined> {
    const encryptedSearchInput = encryptSearchData(searchInput);
    const [searchRecord] = await db
      .select()
      .from(searchHistory)
      .where(eq(searchHistory.searchInput, encryptedSearchInput))
      .orderBy(desc(searchHistory.createdAt))
      .limit(1);
    
    if (!searchRecord) return undefined;
    
    // Decrypt for return
    return {
      ...searchRecord,
      searchInput: decryptSearchData(searchRecord.searchInput)
    };
  }

  async getAllSearchHistory(): Promise<SearchHistory[]> {
    const records = await db
      .select()
      .from(searchHistory)
      .orderBy(desc(searchHistory.createdAt));
    
    // Decrypt search inputs for display
    return records.map(record => ({
      ...record,
      searchInput: record.searchInput ? decryptSearchData(record.searchInput) : record.searchInput
    }));
  }

  async getRecentSearchHistory(limit: number = 50): Promise<SearchHistory[]> {
    return await db
      .select()
      .from(searchHistory)
      .orderBy(desc(searchHistory.createdAt))
      .limit(limit);
  }

  async getUserSearchHistory(userId: number, limit: number = 50): Promise<SearchHistory[]> {
    const records = await db
      .select()
      .from(searchHistory)
      .where(eq(searchHistory.userId, userId))
      .orderBy(desc(searchHistory.createdAt))
      .limit(limit);
    
    // Decrypt search inputs for display
    return records.map(record => ({
      ...record,
      searchInput: decryptSearchData(record.searchInput)
    }));
  }

  async createSearchHistoryWithResult(
    searchInput: string, 
    searchInputType: string, 
    product?: Product | null, 
    error?: string,
    lookupSource?: string,
    userId?: number
  ): Promise<SearchHistory> {
    // Check for duplicate search input first
    const existingSearch = await this.getSearchHistoryByInput(searchInput);
    if (existingSearch) {
      console.log(`Duplicate search input detected: "${searchInput}". Skipping database save.`);
      return existingSearch;
    }

    // Generate unique search ID
    const searchId = generateSearchId();

    // Encrypt sensitive search data
    const encryptedSearchInput = encryptSearchData(searchInput);
    
    // Prepare search history data
    const searchHistoryData: InsertSearchHistory = {
      searchId,
      searchInput: encryptedSearchInput,
      searchInputType,
      userId: userId || null,
      resultFound: !!product,
      productBarcode: product?.barcode || null,
      productName: product?.productName || null,
      productBrands: product?.brands || null,
      productImageUrl: product?.imageUrl || null,
      productIngredientsText: product?.ingredientsText || null,
      productNutriments: product?.nutriments || null,
      processingScore: product?.processingScore || null,
      processingExplanation: product?.processingExplanation || null,
      glycemicIndex: product?.glycemicIndex || null,
      glycemicLoad: product?.glycemicLoad || null,
      glycemicExplanation: product?.glycemicExplanation || null,
      dataSource: product?.dataSource || null,
      lookupSource: lookupSource || null,
      errorMessage: error || null,
      
      // AI-Generated Insights from Products - automatically saved to search history
      nutriBotInsight: product?.nutriBotInsight || null,
      funFacts: product?.funFacts || null,
      nutritionSpotlight: product?.nutritionSpotlight || null,
      ingredientsList: product?.ingredientsList || null,
      glycemicImpact: product?.glycemicImpact || null,
      nutritionFact: product?.nutritionFact || null,
      processingAnalysis: product?.processingAnalysis || null,
      ingredientCategories: product?.ingredientCategories || null,
    };

    const [searchRecord] = await db
      .insert(searchHistory)
      .values(searchHistoryData)
      .returning();
    
    console.log(`Created search history record for: "${searchInput}" with result: ${!!product}`);
    return searchRecord;
  }


  async updateSearchHistoryWithAIInsights(
    searchId: string, 
    insights: {
      nutriBotInsight?: string;
      funFacts?: string;
      nutritionSpotlight?: string;
      ingredientsList?: any;
      glycemicImpact?: string;
      nutritionFact?: string;
      processingAnalysis?: string;
      ingredientCategories?: any;
    }
  ): Promise<SearchHistory | undefined> {
    const [updatedRecord] = await db
      .update(searchHistory)
      .set({
        nutriBotInsight: insights.nutriBotInsight || null,
        funFacts: insights.funFacts || null,
        nutritionSpotlight: insights.nutritionSpotlight || null,
        ingredientsList: insights.ingredientsList || null,
        glycemicImpact: insights.glycemicImpact || null,
        nutritionFact: insights.nutritionFact || null,
        processingAnalysis: insights.processingAnalysis || null,
        ingredientCategories: insights.ingredientCategories || null,
      })
      .where(eq(searchHistory.searchId, searchId))
      .returning();
    
    console.log(`Updated search history record ${searchId} with AI insights`);
    return updatedRecord || undefined;
  }

  async updateSearchHistoryWithCarbonFootprint(barcode: string, carbonData: {
    carbonFootprint: number;
    carbonFootprintExplanation: string;
  }): Promise<boolean> {
    try {
      const result = await db
        .update(searchHistory)
        .set({
          carbonFootprint: carbonData.carbonFootprint,
          carbonFootprintExplanation: carbonData.carbonFootprintExplanation
        })
        .where(eq(searchHistory.productBarcode, barcode));

      console.log(`Updated search history with carbon footprint for barcode: ${barcode}`);
      return true;
    } catch (error) {
      console.error("Failed to update search history with carbon footprint:", error);
      return false;
    }
  }

  // Admin settings methods
  async getAdminSetting(settingKey: string): Promise<AdminSetting | undefined> {
    const [setting] = await db.select().from(adminSettings).where(eq(adminSettings.settingKey, settingKey));
    return setting || undefined;
  }

  async getAllAdminSettings(): Promise<AdminSetting[]> {
    return await db.select().from(adminSettings).orderBy(adminSettings.category, adminSettings.settingKey);
  }

  async getAdminSettingsByCategory(category: string): Promise<AdminSetting[]> {
    return await db.select().from(adminSettings)
      .where(eq(adminSettings.category, category))
      .orderBy(adminSettings.settingKey);
  }

  async createAdminSetting(setting: InsertAdminSetting): Promise<AdminSetting> {
    const [newSetting] = await db
      .insert(adminSettings)
      .values(setting)
      .returning();
    return newSetting;
  }

  async updateAdminSetting(settingKey: string, settingValue: string): Promise<AdminSetting | undefined> {
    const [updatedSetting] = await db
      .update(adminSettings)
      .set({ 
        settingValue,
        updatedAt: new Date()
      })
      .where(eq(adminSettings.settingKey, settingKey))
      .returning();
    return updatedSetting || undefined;
  }

  async deleteAdminSetting(settingKey: string): Promise<boolean> {
    const result = await db.delete(adminSettings).where(eq(adminSettings.settingKey, settingKey));
    return (result.rowCount || 0) > 0;
  }

  async initializeDefaultSettings(): Promise<void> {
    const defaultSettings: InsertAdminSetting[] = [
      {
        settingKey: 'camera_timeout',
        settingValue: '40',
        settingType: 'integer',
        description: 'Number of seconds before the barcode camera times out',
        category: 'search_engine'
      },
      {
        settingKey: 'default_ai_provider',
        settingValue: 'ChatGPT',
        settingType: 'select',
        description: 'Default AI provider for product analysis and nutrition insights',
        category: 'ai_settings'
      },
      {
        settingKey: 'tutorial_overlay_enabled',
        settingValue: 'false',
        settingType: 'boolean',
        description: 'Enable or disable the tutorial overlay for new users',
        category: 'user_interface'
      }
    ];

    for (const setting of defaultSettings) {
      const existingSetting = await this.getAdminSetting(setting.settingKey);
      if (!existingSetting) {
        await this.createAdminSetting(setting);
      }
    }
  }

  // User settings methods
  async getUserSetting(userId: number, settingKey: string): Promise<UserSetting | undefined> {
    const [setting] = await db.select().from(userSettings)
      .where(and(eq(userSettings.userId, userId), eq(userSettings.settingKey, settingKey)));
    return setting || undefined;
  }

  async getUserSettings(userId: number): Promise<UserSetting[]> {
    return await db.select().from(userSettings)
      .where(eq(userSettings.userId, userId))
      .orderBy(userSettings.settingKey);
  }

  async createUserSetting(setting: InsertUserSetting): Promise<UserSetting> {
    const [newSetting] = await db
      .insert(userSettings)
      .values(setting)
      .returning();
    return newSetting;
  }

  async updateUserSetting(userId: number, settingKey: string, settingValue: string): Promise<UserSetting | undefined> {
    const [updatedSetting] = await db
      .update(userSettings)
      .set({ 
        settingValue,
        updatedAt: new Date()
      })
      .where(and(eq(userSettings.userId, userId), eq(userSettings.settingKey, settingKey)))
      .returning();
    return updatedSetting || undefined;
  }

  async deleteUserSetting(userId: number, settingKey: string): Promise<boolean> {
    const result = await db.delete(userSettings)
      .where(and(eq(userSettings.userId, userId), eq(userSettings.settingKey, settingKey)));
    return (result.rowCount || 0) > 0;
  }

  async upsertUserSetting(userId: number, settingKey: string, settingValue: string): Promise<UserSetting> {
    // Try to update first
    const updated = await this.updateUserSetting(userId, settingKey, settingValue);
    if (updated) {
      return updated;
    }
    
    // If no update, create new
    return await this.createUserSetting({
      userId,
      settingKey,
      settingValue
    });
  }

  async clearAllSearchHistory(): Promise<void> {
    await db.delete(searchHistory);
  }

  // Media storage methods
  async getMediaById(id: number): Promise<Media | undefined> {
    const [mediaFile] = await db.select().from(media).where(eq(media.id, id));
    return mediaFile || undefined;
  }

  async getMediaByFilename(filename: string): Promise<Media | undefined> {
    const [mediaFile] = await db.select().from(media).where(eq(media.filename, filename));
    return mediaFile || undefined;
  }

  async createMedia(insertMedia: InsertMedia): Promise<Media> {
    const [mediaFile] = await db
      .insert(media)
      .values({
        ...insertMedia,
        createdAt: new Date(),
        updatedAt: new Date()
      })
      .returning();
    return mediaFile;
  }

  async updateMedia(id: number, updates: Partial<InsertMedia>): Promise<Media | undefined> {
    const [updatedMedia] = await db
      .update(media)
      .set({
        ...updates,
        updatedAt: new Date()
      })
      .where(eq(media.id, id))
      .returning();
    return updatedMedia || undefined;
  }

  async deleteMedia(id: number): Promise<boolean> {
    const result = await db.delete(media).where(eq(media.id, id));
    return (result.rowCount || 0) > 0;
  }

  async getMediaByUser(userId: number): Promise<Media[]> {
    return await db.select().from(media)
      .where(eq(media.uploadedBy, userId))
      .orderBy(desc(media.createdAt));
  }

  async getPublicMedia(): Promise<Media[]> {
    return await db.select().from(media)
      .where(and(eq(media.isPublic, true), eq(media.isActive, true)))
      .orderBy(desc(media.createdAt));
  }

  async getMediaByType(mediaType: string): Promise<Media[]> {
    return await db.select().from(media)
      .where(and(eq(media.mediaType, mediaType), eq(media.isActive, true)))
      .orderBy(desc(media.createdAt));
  }

  async getMediaByTags(tags: string[]): Promise<Media[]> {
    return await db.select().from(media)
      .where(and(
        sql`tags && ${tags}`, // PostgreSQL array overlap operator
        eq(media.isActive, true)
      ))
      .orderBy(desc(media.createdAt));
  }

  // Notification methods
  async getNotificationById(id: number): Promise<Notification | undefined> {
    const [notification] = await db.select().from(notifications).where(eq(notifications.id, id));
    return notification || undefined;
  }

  async getNotificationsByUser(userId: number): Promise<Notification[]> {
    return await db.select().from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.isArchived, false)))
      .orderBy(desc(notifications.createdAt));
  }

  async getUnreadNotificationsByUser(userId: number): Promise<Notification[]> {
    return await db.select().from(notifications)
      .where(and(
        eq(notifications.userId, userId),
        eq(notifications.isRead, false),
        eq(notifications.isArchived, false)
      ))
      .orderBy(desc(notifications.createdAt));
  }

  async getUnreadNotificationCount(userId: number): Promise<number> {
    const [result] = await db.select({ count: sql`count(*)` }).from(notifications)
      .where(and(
        eq(notifications.userId, userId),
        eq(notifications.isRead, false),
        eq(notifications.isArchived, false)
      ));
    return Number(result.count);
  }

  async createNotification(insertNotification: InsertNotification): Promise<Notification> {
    const [notification] = await db
      .insert(notifications)
      .values({
        ...insertNotification,
        createdAt: new Date()
      })
      .returning();
    return notification;
  }

  async markNotificationAsRead(id: number): Promise<Notification | undefined> {
    const [updatedNotification] = await db
      .update(notifications)
      .set({ 
        isRead: true,
        readAt: new Date()
      })
      .where(eq(notifications.id, id))
      .returning();
    return updatedNotification || undefined;
  }

  async markNotificationAsUnread(id: number): Promise<Notification | undefined> {
    const [updatedNotification] = await db
      .update(notifications)
      .set({ 
        isRead: false,
        readAt: null
      })
      .where(eq(notifications.id, id))
      .returning();
    return updatedNotification || undefined;
  }

  async markAllNotificationsAsRead(userId: number): Promise<void> {
    await db
      .update(notifications)
      .set({ 
        isRead: true,
        readAt: new Date()
      })
      .where(and(
        eq(notifications.userId, userId),
        eq(notifications.isRead, false)
      ));
  }

  async archiveNotification(id: number): Promise<Notification | undefined> {
    const [updatedNotification] = await db
      .update(notifications)
      .set({ 
        isArchived: true
      })
      .where(eq(notifications.id, id))
      .returning();
    return updatedNotification || undefined;
  }

  async deleteNotification(id: number): Promise<boolean> {
    const result = await db.delete(notifications).where(eq(notifications.id, id));
    return (result.rowCount || 0) > 0;
  }

  async deleteAllNotifications(userId: number): Promise<void> {
    await db.delete(notifications).where(eq(notifications.userId, userId));
  }

  // Blog post methods
  async getBlogPostById(id: number): Promise<BlogPost | undefined> {
    const [blogPost] = await db.select().from(blogPosts).where(eq(blogPosts.id, id));
    return blogPost || undefined;
  }

  async getBlogPostBySlug(slug: string): Promise<BlogPost | undefined> {
    const [blogPost] = await db.select().from(blogPosts).where(eq(blogPosts.slug, slug));
    return blogPost || undefined;
  }

  async getAllBlogPosts(): Promise<BlogPost[]> {
    return await db.select().from(blogPosts)
      .orderBy(desc(blogPosts.publishedAt));
  }

  async getPublishedBlogPosts(): Promise<BlogPost[]> {
    return await db.select().from(blogPosts)
      .where(eq(blogPosts.isPublished, true))
      .orderBy(desc(blogPosts.publishedAt));
  }

  async getBlogPostsByAuthor(authorId: number): Promise<BlogPost[]> {
    return await db.select().from(blogPosts)
      .where(eq(blogPosts.authorId, authorId))
      .orderBy(desc(blogPosts.publishedAt));
  }

  async getBlogPostsByTag(tag: string): Promise<BlogPost[]> {
    return await db.select().from(blogPosts)
      .where(and(
        sql`tags && ${[tag]}`, // PostgreSQL array overlap operator
        eq(blogPosts.isPublished, true)
      ))
      .orderBy(desc(blogPosts.publishedAt));
  }

  async createBlogPost(insertBlogPost: InsertBlogPost): Promise<BlogPost> {
    // Generate slug from title if not provided
    const slug = insertBlogPost.slug || this.generateSlug(insertBlogPost.title);
    
    // Calculate reading time (average 200 words per minute)
    const wordCount = insertBlogPost.content.split(/\s+/).length;
    const readTime = Math.ceil(wordCount / 200);
    
    // Generate excerpt if not provided
    const excerpt = insertBlogPost.excerpt || this.generateExcerpt(insertBlogPost.content);

    const [blogPost] = await db
      .insert(blogPosts)
      .values({
        ...insertBlogPost,
        slug,
        readTime,
        excerpt,
        publishedAt: new Date(),
        updatedAt: new Date()
      })
      .returning();
    return blogPost;
  }

  async updateBlogPost(id: number, updates: Partial<InsertBlogPost>): Promise<BlogPost | undefined> {
    // Update slug if title changed
    if (updates.title && !updates.slug) {
      updates.slug = this.generateSlug(updates.title);
    }
    
    // Recalculate reading time if content changed
    if (updates.content) {
      const wordCount = updates.content.split(/\s+/).length;
      updates.readTime = Math.ceil(wordCount / 200);
      
      // Update excerpt if not provided
      if (!updates.excerpt) {
        updates.excerpt = this.generateExcerpt(updates.content);
      }
    }

    const [updatedBlogPost] = await db
      .update(blogPosts)
      .set({ 
        ...updates,
        updatedAt: new Date()
      })
      .where(eq(blogPosts.id, id))
      .returning();
    return updatedBlogPost || undefined;
  }

  async deleteBlogPost(id: number): Promise<boolean> {
    const result = await db.delete(blogPosts).where(eq(blogPosts.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  async incrementViewCount(id: number): Promise<void> {
    await db
      .update(blogPosts)
      .set({
        viewCount: sql`${blogPosts.viewCount} + 1`
      })
      .where(eq(blogPosts.id, id));
  }

  async searchBlogPosts(query: string): Promise<BlogPost[]> {
    const searchQuery = `%${query}%`;
    return await db.select().from(blogPosts)
      .where(and(
        or(
          sql`${blogPosts.title} ILIKE ${searchQuery}`,
          sql`${blogPosts.content} ILIKE ${searchQuery}`,
          sql`${blogPosts.author} ILIKE ${searchQuery}`,
          sql`array_to_string(${blogPosts.tags}, ' ') ILIKE ${searchQuery}`
        ),
        eq(blogPosts.isPublished, true)
      ))
      .orderBy(desc(blogPosts.publishedAt));
  }

  private generateSlug(title: string): string {
    return title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '') // Remove leading/trailing hyphens
      .substring(0, 100);
  }

  private generateExcerpt(content: string): string {
    const plainText = content.replace(/<[^>]*>/g, ''); // Remove HTML tags
    return plainText.length > 200 ? plainText.substring(0, 200) + '...' : plainText;
  }

  // Nutrition tracking implementations
  async createDiaryEntry(entry: InsertDiaryEntry): Promise<DiaryEntry> {
    const [created] = await db.insert(diaryEntries).values(entry).returning();
    return created;
  }

  async updateDiaryEntry(id: number, updates: Partial<InsertDiaryEntry>): Promise<DiaryEntry | undefined> {
    const [updated] = await db
      .update(diaryEntries)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(diaryEntries.id, id))
      .returning();
    return updated || undefined;
  }

  async deleteDiaryEntry(id: number, userId?: number): Promise<boolean> {
    const conditions = [eq(diaryEntries.id, id)];
    if (userId) {
      conditions.push(eq(diaryEntries.userId, userId));
    }
    
    const result = await db.delete(diaryEntries).where(and(...conditions));
    return (result.rowCount ?? 0) > 0;
  }

  async getDiaryEntriesByUser(userId: number): Promise<DiaryEntry[]> {
    return await db.select().from(diaryEntries)
      .where(eq(diaryEntries.userId, userId))
      .orderBy(desc(diaryEntries.consumedAt));
  }

  async getDiaryEntriesByUserAndDate(userId: number, date: string): Promise<DiaryEntry[]> {
    const startDate = new Date(date);
    const endDate = new Date(date);
    endDate.setDate(endDate.getDate() + 1);
    
    return await db.select().from(diaryEntries)
      .where(and(
        eq(diaryEntries.userId, userId),
        sql`${diaryEntries.consumedAt} >= ${startDate}`,
        sql`${diaryEntries.consumedAt} < ${endDate}`
      ))
      .orderBy(diaryEntries.consumedAt);
  }

  async getRecentDiaryEntries(userId: number, limit: number): Promise<DiaryEntry[]> {
    return await db.select().from(diaryEntries)
      .where(eq(diaryEntries.userId, userId))
      .orderBy(desc(diaryEntries.consumedAt))
      .limit(limit);
  }

  async getDiaryEntries(userId: number, date?: string, limit: number = 50): Promise<DiaryEntry[]> {
    if (date) {
      // If date is provided, get entries for that specific date
      return await this.getDiaryEntriesByUserAndDate(userId, date);
    } else {
      // If no date, get recent entries with limit
      return await this.getRecentDiaryEntries(userId, limit);
    }
  }

  // Data change requests implementation
  async createDataChangeRequest(request: InsertDataChangeRequest): Promise<DataChangeRequest> {
    const [created] = await db.insert(dataChangeRequests).values(request).returning();
    return created;
  }

  async getDataChangeRequestsByUser(userId: number): Promise<DataChangeRequest[]> {
    return await db.select().from(dataChangeRequests)
      .where(eq(dataChangeRequests.userId, userId))
      .orderBy(desc(dataChangeRequests.createdAt));
  }

  async getAllDataChangeRequests(): Promise<DataChangeRequest[]> {
    return await db.select().from(dataChangeRequests)
      .orderBy(desc(dataChangeRequests.createdAt));
  }

  async getDataChangeRequestsByStatus(status: string): Promise<DataChangeRequest[]> {
    return await db.select().from(dataChangeRequests)
      .where(eq(dataChangeRequests.status, status))
      .orderBy(desc(dataChangeRequests.createdAt));
  }

  async getDataChangeRequestById(id: number): Promise<DataChangeRequest | undefined> {
    const [request] = await db.select().from(dataChangeRequests).where(eq(dataChangeRequests.id, id));
    return request || undefined;
  }

  async updateDataChangeRequest(id: number, updates: Partial<InsertDataChangeRequest>): Promise<DataChangeRequest | undefined> {
    const [updated] = await db
      .update(dataChangeRequests)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(dataChangeRequests.id, id))
      .returning();
    return updated || undefined;
  }

  async approveDataChangeRequest(id: number, reviewedBy: number, reviewComments?: string): Promise<DataChangeRequest | undefined> {
    const [updated] = await db
      .update(dataChangeRequests)
      .set({ 
        status: 'approved',
        reviewedBy,
        reviewedAt: new Date(),
        reviewComments,
        updatedAt: new Date()
      })
      .where(eq(dataChangeRequests.id, id))
      .returning();
    return updated || undefined;
  }

  async rejectDataChangeRequest(id: number, reviewedBy: number, reviewComments?: string): Promise<DataChangeRequest | undefined> {
    const [updated] = await db
      .update(dataChangeRequests)
      .set({ 
        status: 'rejected',
        reviewedBy,
        reviewedAt: new Date(),
        reviewComments,
        updatedAt: new Date()
      })
      .where(eq(dataChangeRequests.id, id))
      .returning();
    return updated || undefined;
  }

  async getAdminUsers(): Promise<User[]> {
    return await db.select().from(users).where(eq(users.accountType, 'Admin'));
  }

  async updateProductByBarcode(barcode: string, updates: Partial<InsertProduct>): Promise<Product | undefined> {
    const [updated] = await db
      .update(products)
      .set(updates)
      .where(eq(products.barcode, barcode))
      .returning();
    return updated || undefined;
  }

  async createUserGoals(goals: InsertUserGoals): Promise<UserGoals> {
    const [created] = await db.insert(userGoals).values(goals).returning();
    return created;
  }

  async updateUserGoals(userId: number, updates: Partial<InsertUserGoals>): Promise<UserGoals | undefined> {
    const [updated] = await db
      .update(userGoals)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(userGoals.userId, userId))
      .returning();
    return updated || undefined;
  }

  async getUserGoals(userId: number): Promise<UserGoals | undefined> {
    const [goals] = await db.select().from(userGoals)
      .where(eq(userGoals.userId, userId))
      .limit(1);
    return goals || undefined;
  }

  async createUserProfile(profile: InsertUserProfile): Promise<UserProfile> {
    const [created] = await db.insert(userProfiles).values(profile).returning();
    return created;
  }

  async updateUserProfile(userId: number, updates: Partial<InsertUserProfile>): Promise<UserProfile | undefined> {
    const [updated] = await db
      .update(userProfiles)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(userProfiles.userId, userId))
      .returning();
    return updated || undefined;
  }

  async getUserProfile(userId: number): Promise<UserProfile | undefined> {
    const [profile] = await db.select().from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    return profile || undefined;
  }

  // Removed duplicate createWeightEntry method

  // Removed duplicate getWeightEntriesByUser method


  async getDailyNutritionProgress(userId: number, date: string): Promise<{
    calories: number;
    fat: number;
    carbs: number;
    proteins: number;
    salt: number;
    fiber: number;
    averageProcessingScore: number;
    entriesCount: number;
  }> {
    const startDate = new Date(date);
    const endDate = new Date(date);
    endDate.setDate(endDate.getDate() + 1);
    
    const entries = await db.select().from(diaryEntries)
      .where(and(
        eq(diaryEntries.userId, userId),
        sql`${diaryEntries.consumedAt} >= ${startDate}`,
        sql`${diaryEntries.consumedAt} < ${endDate}`
      ));

    let calories = 0, fat = 0, carbs = 0, proteins = 0, salt = 0, fiber = 0;
    let totalProcessingScore = 0, processingEntries = 0;

    for (const entry of entries) {
      const serving = entry.servingSize || 1;
      calories += (entry.calories || 0) * serving;
      fat += (entry.fat || 0) * serving;
      carbs += (entry.carbohydrates || 0) * serving;
      proteins += (entry.proteins || 0) * serving;
      salt += (entry.salt || 0) * serving;
      fiber += (entry.fiber || 0) * serving;
      
      if (entry.processingScore !== null && entry.processingScore !== undefined) {
        totalProcessingScore += entry.processingScore;
        processingEntries++;
      }
    }

    return {
      calories: Math.round(calories * 100) / 100,
      fat: Math.round(fat * 100) / 100,
      carbs: Math.round(carbs * 100) / 100,
      proteins: Math.round(proteins * 100) / 100,
      salt: Math.round(salt * 100) / 100,
      fiber: Math.round(fiber * 100) / 100,
      averageProcessingScore: processingEntries > 0 ? Math.round((totalProcessingScore / processingEntries) * 100) / 100 : 0,
      entriesCount: entries.length,
    };
  }

  // Get daily nutrition statistics (for Stats tab)
  async getDailyNutritionStats(userId: number, date: string): Promise<{
    totalCalories: number;
    totalFat: number;
    totalCarbs: number;
    totalProteins: number;
    totalSalt: number;
    totalFiber: number;
    entriesCount: number;
    averageProcessingScore: number;
  }> {
    const startDate = new Date(date);
    const endDate = new Date(date);
    endDate.setDate(endDate.getDate() + 1);
    
    const entries = await db.select().from(diaryEntries)
      .where(and(
        eq(diaryEntries.userId, userId),
        sql`${diaryEntries.consumedAt} >= ${startDate}`,
        sql`${diaryEntries.consumedAt} < ${endDate}`
      ));

    let calories = 0, fat = 0, carbs = 0, proteins = 0, salt = 0, fiber = 0;
    let totalProcessingScore = 0, processingEntries = 0;

    for (const entry of entries) {
      const serving = entry.servingSize || 1;
      calories += (entry.calories || 0) * serving;
      fat += (entry.fat || 0) * serving;
      carbs += (entry.carbohydrates || 0) * serving;
      proteins += (entry.proteins || 0) * serving;
      salt += (entry.salt || 0) * serving;
      fiber += (entry.fiber || 0) * serving;
      
      if (entry.processingScore !== null && entry.processingScore !== undefined) {
        totalProcessingScore += entry.processingScore;
        processingEntries++;
      }
    }

    return {
      totalCalories: Math.round(calories * 100) / 100,
      totalFat: Math.round(fat * 100) / 100,
      totalCarbs: Math.round(carbs * 100) / 100,
      totalProteins: Math.round(proteins * 100) / 100,
      totalSalt: Math.round(salt * 100) / 100,
      totalFiber: Math.round(fiber * 100) / 100,
      entriesCount: entries.length,
      averageProcessingScore: processingEntries > 0 ? Math.round((totalProcessingScore / processingEntries) * 100) / 100 : 0,
    };
  }

  // ==================== Product Database Management Methods ====================

  async getAllProductDatabases(): Promise<ProductDatabase[]> {
    return await db.select().from(productDatabases)
      .orderBy(productDatabases.priority);
  }

  async getProductDatabaseById(id: number): Promise<ProductDatabase | undefined> {
    const [database] = await db.select().from(productDatabases)
      .where(eq(productDatabases.id, id))
      .limit(1);
    return database || undefined;
  }

  async getProductDatabaseByName(databaseName: string): Promise<ProductDatabase | undefined> {
    const [database] = await db.select().from(productDatabases)
      .where(eq(productDatabases.databaseName, databaseName))
      .limit(1);
    return database || undefined;
  }

  async createProductDatabase(database: InsertProductDatabase): Promise<ProductDatabase> {
    const [created] = await db.insert(productDatabases).values({
      ...database,
      updatedAt: new Date()
    }).returning();
    return created;
  }

  async updateProductDatabase(id: number, updates: Partial<InsertProductDatabase>): Promise<ProductDatabase | undefined> {
    const [updated] = await db
      .update(productDatabases)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(productDatabases.id, id))
      .returning();
    return updated || undefined;
  }

  async deleteProductDatabase(id: number): Promise<boolean> {
    const result = await db.delete(productDatabases)
      .where(eq(productDatabases.id, id));
    return result.rowCount !== null && result.rowCount > 0;
  }

  async reorderProductDatabases(databases: Array<{ id: number; priority: number }>): Promise<ProductDatabase[]> {
    // Update priorities in a transaction
    const updatedDatabases: ProductDatabase[] = [];
    
    for (const { id, priority } of databases) {
      const [updated] = await db
        .update(productDatabases)
        .set({ priority, updatedAt: new Date() })
        .where(eq(productDatabases.id, id))
        .returning();
      if (updated) {
        updatedDatabases.push(updated);
      }
    }
    
    // Return all databases in new order
    return await this.getAllProductDatabases();
  }

  async testProductDatabase(id: number, testBarcode: string): Promise<any> {
    const database = await this.getProductDatabaseById(id);
    if (!database) {
      throw new Error('Database not found');
    }

    // Import the specific database test function dynamically
    const startTime = Date.now();
    let result = null;
    let error = null;

    try {
      // Import the corresponding test function based on database name
      const testFunction = await this.getTestFunctionForDatabase(database.databaseName);
      result = await testFunction(testBarcode);
      
      // Update database stats
      const responseTime = Date.now() - startTime;
      const hasData = result !== null && result !== undefined;
      
      await this.updateProductDatabase(id, {
        lastTestedAt: new Date(),
        averageResponseTime: responseTime,
        isOperational: true,
        dataFoundRate: hasData ? 100 : 0
      });

    } catch (testError: any) {
      error = testError.message;
      
      // Update database as not operational
      await this.updateProductDatabase(id, {
        lastTestedAt: new Date(),
        isOperational: false
      });
    }

    return {
      databaseName: database.displayName,
      testBarcode,
      success: error === null,
      hasData: result !== null,
      responseTime: Date.now() - startTime,
      error,
      result: result ? 'Data found' : 'No data found'
    };
  }

  async testAllProductDatabases(testBarcode: string): Promise<any[]> {
    const databases = await this.getAllProductDatabases();
    const results = [];

    for (const database of databases.filter(db => db.isEnabled)) {
      try {
        const testResult = await this.testProductDatabase(database.id, testBarcode);
        results.push(testResult);
      } catch (error: any) {
        results.push({
          databaseName: database.displayName,
          testBarcode,
          success: false,
          hasData: false,
          error: error.message,
          result: 'Test failed'
        });
      }
    }

    return results;
  }

  private async getTestFunctionForDatabase(databaseName: string): Promise<(barcode: string) => Promise<any>> {
    // Map database names to their corresponding modules and functions
    const databaseMap: { [key: string]: { module: string; function: string } } = {
      'OpenFoodFacts': { module: './lib/openfoodfacts', function: 'fetchProductFromOpenFoodFacts' },
      'USDA_FoodData_Central': { module: './lib/usda', function: 'fetchProductFromUSDA' },
      'FoodDB_CA': { module: './lib/fooddb-ca', function: 'fetchProductFromFoodDBCA' },
      'USDA_FDC': { module: './lib/usda-fdc', function: 'fetchProductFromUSDAFDC' },
      'OpenNutrition': { module: './lib/opennutrition', function: 'fetchProductFromOpenNutrition' },
      'Nutritionix': { module: './lib/nutritionix', function: 'fetchProductFromNutritionix' },
      'Spoonacular': { module: './lib/spoonacular', function: 'fetchProductFromSpoonacular' },
      'API_Ninjas': { module: './lib/api-ninjas', function: 'fetchProductFromAPINinjas' },
      'FoodData_Central_USDA': { module: './lib/fooddata-central', function: 'fetchProductFromFoodDataCentral' },
      'EFSA': { module: './lib/efsa', function: 'fetchProductFromEFSA' },
      'Health_Canada': { module: './lib/health-canada', function: 'fetchProductFromHealthCanada' },
      'Barcode_Spider': { module: './lib/barcode-spider', function: 'fetchProductFromBarcodeSpider' },
      'EAN_Search': { module: './lib/ean-search', function: 'fetchProductFromEANSearch' },
      'UPC_Database': { module: './lib/upc', function: 'fetchProductFromUPCDatabase' }
    };

    const config = databaseMap[databaseName];
    if (!config) {
      throw new Error(`No test function found for database: ${databaseName}`);
    }

    // Dynamically import the function from the correct module
    try {
      const module = await import(config.module);
      return module[config.function];
    } catch (error) {
      throw new Error(`Failed to import test function for ${databaseName} from ${config.module}: ${error}`);
    }
  }

  async initializeDefaultProductDatabases(): Promise<ProductDatabase[]> {
    // Check if databases are already initialized
    const existingCount = await db.select({ count: sql`count(*)` }).from(productDatabases);
    if (existingCount[0]?.count && Number(existingCount[0].count) > 0) {
      return await this.getAllProductDatabases();
    }

    // Default database configurations based on the current cascading system
    const defaultDatabases: InsertProductDatabase[] = [
      {
        databaseName: 'OpenFoodFacts',
        displayName: 'OpenFoodFacts (Primary)',
        priority: 1,
        isEnabled: true,
        apiEndpoint: 'https://world.openfoodfacts.org/api/v0/product/',
        requiresApiKey: false,
        apiKeyConfigured: false,
        description: 'Global, crowd-sourced food database with comprehensive product information',
        coverage: 'Global',
        dataType: 'Nutrition, Ingredients, Processing',
        isOperational: true
      },
      {
        databaseName: 'USDA_FoodData_Central',
        displayName: 'USDA FoodData Central (Secondary)',
        priority: 2,
        isEnabled: true,
        apiEndpoint: 'https://api.nal.usda.gov/fdc/v1/',
        requiresApiKey: false,
        apiKeyConfigured: false,
        description: 'US government nutrition database',
        coverage: 'United States',
        dataType: 'Nutrition, Scientific Data',
        isOperational: true
      },
      {
        databaseName: 'FoodDB_CA',
        displayName: 'FoodDB.ca',
        priority: 3,
        isEnabled: true,
        apiEndpoint: 'https://fooddb.ca/api/v1/',
        requiresApiKey: false,
        apiKeyConfigured: false,
        description: 'Canadian food database',
        coverage: 'Canada',
        dataType: 'Nutrition, Ingredients',
        isOperational: true
      },
      {
        databaseName: 'USDA_FDC',
        displayName: 'USDA FDC',
        priority: 4,
        isEnabled: true,
        apiEndpoint: 'https://api.nal.usda.gov/fdc/v1/',
        requiresApiKey: true,
        apiKeyConfigured: false,
        description: 'USDA Food Data Central API',
        coverage: 'United States',
        dataType: 'Comprehensive Nutrition Data',
        isOperational: false
      },
      {
        databaseName: 'OpenNutrition',
        displayName: 'OpenNutrition',
        priority: 5,
        isEnabled: true,
        apiEndpoint: 'https://opennutrition.org/api/v1/',
        requiresApiKey: false,
        apiKeyConfigured: false,
        description: 'Open nutrition database',
        coverage: 'Global',
        dataType: 'Nutrition',
        isOperational: true
      },
      {
        databaseName: 'Nutritionix',
        displayName: 'Nutritionix',
        priority: 6,
        isEnabled: true,
        apiEndpoint: 'https://trackapi.nutritionix.com/v2/',
        requiresApiKey: true,
        apiKeyConfigured: false,
        description: 'Commercial nutrition API',
        coverage: 'United States',
        dataType: 'Nutrition, Brand Products',
        isOperational: false
      },
      {
        databaseName: 'Spoonacular',
        displayName: 'Spoonacular',
        priority: 7,
        isEnabled: true,
        apiEndpoint: 'https://api.spoonacular.com/',
        requiresApiKey: true,
        apiKeyConfigured: false,
        description: 'Recipe and food API',
        coverage: 'Global',
        dataType: 'Recipes, Ingredients, Nutrition',
        isOperational: false
      },
      {
        databaseName: 'API_Ninjas',
        displayName: 'API Ninjas',
        priority: 8,
        isEnabled: true,
        apiEndpoint: 'https://api.api-ninjas.com/v1/',
        requiresApiKey: true,
        apiKeyConfigured: false,
        description: 'Multi-purpose API with nutrition data',
        coverage: 'Global',
        dataType: 'Nutrition',
        isOperational: false
      },
      {
        databaseName: 'FoodData_Central_USDA',
        displayName: 'FoodData Central (USDA)',
        priority: 9,
        isEnabled: true,
        apiEndpoint: 'https://api.nal.usda.gov/fdc/v1/',
        requiresApiKey: false,
        apiKeyConfigured: false,
        description: 'USDA comprehensive food data',
        coverage: 'United States',
        dataType: 'Scientific Nutrition Data',
        isOperational: true
      },
      {
        databaseName: 'EFSA',
        displayName: 'EFSA',
        priority: 10,
        isEnabled: true,
        apiEndpoint: 'https://www.efsa.europa.eu/api/',
        requiresApiKey: false,
        apiKeyConfigured: false,
        description: 'European Food Safety Authority',
        coverage: 'Europe',
        dataType: 'Safety, Nutrition',
        isOperational: true
      },
      {
        databaseName: 'Health_Canada',
        displayName: 'Health Canada',
        priority: 11,
        isEnabled: true,
        apiEndpoint: 'https://food-nutrition.canada.ca/api/',
        requiresApiKey: false,
        apiKeyConfigured: false,
        description: 'Health Canada Food Database',
        coverage: 'Canada',
        dataType: 'Nutrition, Regulations',
        isOperational: true
      },
      {
        databaseName: 'Barcode_Spider',
        displayName: 'Barcode Spider',
        priority: 12,
        isEnabled: true,
        apiEndpoint: 'https://api.barcodespider.com/v1/',
        requiresApiKey: false,
        apiKeyConfigured: false,
        description: 'Barcode lookup service',
        coverage: 'Global',
        dataType: 'Product Information',
        isOperational: true
      },
      {
        databaseName: 'EAN_Search',
        displayName: 'EAN Search',
        priority: 13,
        isEnabled: true,
        apiEndpoint: 'https://api.ean-search.org/',
        requiresApiKey: false,
        apiKeyConfigured: false,
        description: 'EAN barcode search',
        coverage: 'Global',
        dataType: 'Product Identification',
        isOperational: true
      },
      {
        databaseName: 'UPC_Database',
        displayName: 'UPC Database',
        priority: 14,
        isEnabled: true,
        apiEndpoint: 'https://api.upcitemdb.com/prod/trial/',
        requiresApiKey: false,
        apiKeyConfigured: false,
        description: 'UPC barcode database',
        coverage: 'Global',
        dataType: 'Product Information',
        isOperational: true
      }
    ];

    // Insert all default databases
    const createdDatabases = await db.insert(productDatabases)
      .values(defaultDatabases)
      .returning();

    return createdDatabases;
  }

  // ==================== Device Identifier Methods ====================

  async logDeviceIdentifier(deviceData: any): Promise<DeviceIdentifier> {
    try {
      // Create a hash from device/browser information
      const identifierString = `${deviceData.userAgent || ''}-${deviceData.screenResolution || ''}-${deviceData.timezone || ''}`;
      const identifierHash = hashForSearch(identifierString);

      // Check if device already exists
      const existing = await this.getDeviceIdentifierByHash(identifierHash);
      
      if (existing) {
        // Update last seen and increment visit count
        const [updated] = await db
          .update(deviceIdentifiers)
          .set({ 
            lastSeen: new Date(),
            visitCount: sql`${deviceIdentifiers.visitCount} + 1`
          })
          .where(eq(deviceIdentifiers.identifierHash, identifierHash))
          .returning();
        return updated;
      } else {
        // Create new device record
        const encryptedData = {
          identifierHash,
          identifierType: deviceData.identifierType || 'browser',
          platform: deviceData.platform || 'web',
          browserInfo: deviceData.userAgent ? encryptPII(deviceData.userAgent) : null,
          deviceInfo: deviceData.deviceInfo ? encryptPII(JSON.stringify(deviceData.deviceInfo)) : null,
          screenResolution: deviceData.screenResolution || null,
          timezone: deviceData.timezone || null,
          language: deviceData.language || null,
          visitCount: 1,
          isActive: true
        };

        const [created] = await db.insert(deviceIdentifiers)
          .values(encryptedData)
          .returning();
        return created;
      }
    } catch (error) {
      console.error('Error logging device identifier:', error);
      throw error;
    }
  }

  async getDeviceIdentifierByHash(identifierHash: string): Promise<DeviceIdentifier | undefined> {
    const [device] = await db.select().from(deviceIdentifiers)
      .where(eq(deviceIdentifiers.identifierHash, identifierHash))
      .limit(1);
    return device || undefined;
  }

  async updateDeviceLastSeen(identifierHash: string): Promise<void> {
    await db
      .update(deviceIdentifiers)
      .set({ lastSeen: new Date() })
      .where(eq(deviceIdentifiers.identifierHash, identifierHash));
  }

  async getDeviceAnalytics(): Promise<any> {
    const totalDevices = await db.select({ count: sql`count(*)` }).from(deviceIdentifiers);
    const activeDevices = await db.select({ count: sql`count(*)` })
      .from(deviceIdentifiers)
      .where(eq(deviceIdentifiers.isActive, true));
    
    const platformStats = await db.select({
      platform: deviceIdentifiers.platform,
      count: sql`count(*)`
    })
    .from(deviceIdentifiers)
    .groupBy(deviceIdentifiers.platform);

    const recentDevices = await db.select({ count: sql`count(*)` })
      .from(deviceIdentifiers)
      .where(sql`${deviceIdentifiers.firstSeen} >= NOW() - INTERVAL '7 days'`);

    return {
      totalDevices: Number(totalDevices[0]?.count || 0),
      activeDevices: Number(activeDevices[0]?.count || 0),
      recentDevices: Number(recentDevices[0]?.count || 0),
      platformStats: platformStats.map(stat => ({
        platform: stat.platform,
        count: Number(stat.count)
      }))
    };
  }

  // ==================== Camera Settings Methods ====================

  async getCameraSettings(): Promise<CameraSettings> {
    try {
      const [settings] = await db.select().from(cameraSettings)
        .where(eq(cameraSettings.id, 1))
        .limit(1);
      
      if (!settings) {
        // Create default settings if none exist
        const [newSettings] = await db.insert(cameraSettings)
          .values({ id: 1 })
          .returning();
        return newSettings;
      }
      
      return settings;
    } catch (error) {
      console.error('Error fetching camera settings:', error);
      throw error;
    }
  }

  async updateCameraSettings(settings: Partial<InsertCameraSettings>): Promise<CameraSettings> {
    try {
      // Filter out timestamp fields that should be handled by the database
      const { createdAt, updatedAt, ...updateData } = settings as any;
      
      const [updated] = await db
        .update(cameraSettings)
        .set({
          ...updateData,
          updatedAt: new Date()
        })
        .where(eq(cameraSettings.id, 1))
        .returning();
      
      if (!updated) {
        throw new Error('Camera settings not found');
      }
      
      return updated;
    } catch (error) {
      console.error('Error updating camera settings:', error);
      throw error;
    }
  }

  async resetCameraSettingsToDefaults(): Promise<CameraSettings> {
    try {
      const defaultSettings = {
        timeout: 30,
        autoStopEnabled: true,
        maxZoomLevel: 3.0,
        minZoomLevel: 1.0,
        defaultZoomLevel: 1.0,
        focusMode: 'continuous',
        flashMode: 'auto',
        scanFrequency: 10,
        enableBeepSound: true,
        enableVibration: true,
        overlayOpacity: 0.70,
        scanAreaSize: 0.60,
        optimizeForCloseRange: true,
        enhanceContrast: true,
        adjustBrightness: 1.0,
        scanIntervalMs: 100,
        torchEnabled: false,
        videoConstraints: '{}',
        preferredCameraId: '',
        enableAutoFocus: true,
        qualityPreset: 'balanced',
        performanceMode: 'balanced',
        errorRecoveryEnabled: true,
        debugMode: false,
        updatedAt: new Date()
      };

      const [updated] = await db
        .update(cameraSettings)
        .set(defaultSettings)
        .where(eq(cameraSettings.id, 1))
        .returning();
      
      if (!updated) {
        // If no settings exist, create them
        const [newSettings] = await db.insert(cameraSettings)
          .values({ id: 1, ...defaultSettings })
          .returning();
        return newSettings;
      }
      
      return updated;
    } catch (error) {
      console.error('Error resetting camera settings:', error);
      throw error;
    }
  }

  // ==================== User Camera Settings Methods ====================

  async getUserCameraSettings(userId: number): Promise<UserCameraSettings> {
    try {
      const [settings] = await db.select().from(userCameraSettings)
        .where(eq(userCameraSettings.userId, userId))
        .limit(1);
      
      if (!settings) {
        // Create default settings for the user if none exist
        return await this.createUserCameraSettings(userId);
      }
      
      return settings;
    } catch (error) {
      console.error('Error fetching user camera settings:', error);
      throw error;
    }
  }

  async createUserCameraSettings(userId: number, settings?: Partial<InsertUserCameraSettings>): Promise<UserCameraSettings> {
    try {
      const defaultSettings = {
        userId,
        timeout: 30,
        autoStopEnabled: true,
        maxZoomLevel: 3.0,
        minZoomLevel: 1.0,
        defaultZoomLevel: 1.0,
        focusMode: 'continuous',
        flashMode: 'auto',
        scanFrequency: 10,
        enableBeepSound: true,
        enableVibration: true,
        overlayOpacity: 0.70,
        scanAreaSize: 0.60,
        optimizeForCloseRange: true,
        enhanceContrast: true,
        adjustBrightness: 1.0,
        scanIntervalMs: 100,
        torchEnabled: false,
        videoConstraints: '{}',
        preferredCameraId: '',
        enableAutoFocus: true,
        qualityPreset: 'balanced',
        performanceMode: 'balanced',
        errorRecoveryEnabled: true,
        debugMode: false,
        ...settings
      };

      const [created] = await db.insert(userCameraSettings)
        .values(defaultSettings)
        .returning();
      
      return created;
    } catch (error) {
      console.error('Error creating user camera settings:', error);
      throw error;
    }
  }

  async updateUserCameraSettings(userId: number, settings: Partial<InsertUserCameraSettings>): Promise<UserCameraSettings> {
    try {
      // Filter out timestamp fields that should be handled by the database
      const { createdAt, updatedAt, userId: _, ...updateData } = settings as any;
      
      const [updated] = await db
        .update(userCameraSettings)
        .set({
          ...updateData,
          updatedAt: new Date()
        })
        .where(eq(userCameraSettings.userId, userId))
        .returning();
      
      if (!updated) {
        // If no settings exist for the user, create them with the provided updates
        return await this.createUserCameraSettings(userId, settings);
      }
      
      return updated;
    } catch (error) {
      console.error('Error updating user camera settings:', error);
      throw error;
    }
  }

  async resetUserCameraSettingsToDefaults(userId: number): Promise<UserCameraSettings> {
    try {
      const defaultSettings = {
        timeout: 30,
        autoStopEnabled: true,
        maxZoomLevel: 3.0,
        minZoomLevel: 1.0,
        defaultZoomLevel: 1.0,
        focusMode: 'continuous',
        flashMode: 'auto',
        scanFrequency: 10,
        enableBeepSound: true,
        enableVibration: true,
        overlayOpacity: 0.70,
        scanAreaSize: 0.60,
        optimizeForCloseRange: true,
        enhanceContrast: true,
        adjustBrightness: 1.0,
        scanIntervalMs: 100,
        torchEnabled: false,
        videoConstraints: '{}',
        preferredCameraId: '',
        enableAutoFocus: true,
        qualityPreset: 'balanced',
        performanceMode: 'balanced',
        errorRecoveryEnabled: true,
        debugMode: false,
        updatedAt: new Date()
      };

      const [updated] = await db
        .update(userCameraSettings)
        .set(defaultSettings)
        .where(eq(userCameraSettings.userId, userId))
        .returning();
      
      if (!updated) {
        // If no settings exist for the user, create them with defaults
        return await this.createUserCameraSettings(userId, defaultSettings);
      }
      
      return updated;
    } catch (error) {
      console.error('Error resetting user camera settings to defaults:', error);
      throw error;
    }
  }

  // ==================== Menu Items Methods ====================

  async getAllMenuItems(): Promise<MenuItem[]> {
    return await db.select().from(menuItems)
      .orderBy(menuItems.order);
  }

  async getMenuItemById(id: number): Promise<MenuItem | undefined> {
    const [item] = await db.select().from(menuItems)
      .where(eq(menuItems.id, id))
      .limit(1);
    return item || undefined;
  }

  async createMenuItem(item: InsertMenuItem): Promise<MenuItem> {
    const [created] = await db.insert(menuItems).values({
      ...item,
      updatedAt: new Date()
    }).returning();
    return created;
  }

  async updateMenuItem(id: number, updates: Partial<InsertMenuItem>): Promise<MenuItem | undefined> {
    const [updated] = await db
      .update(menuItems)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(menuItems.id, id))
      .returning();
    return updated || undefined;
  }

  async deleteMenuItem(id: number): Promise<void> {
    await db.delete(menuItems).where(eq(menuItems.id, id));
  }

  async reorderMenuItems(items: { id: number; order: number }[]): Promise<MenuItem[]> {
    const updatedItems: MenuItem[] = [];
    
    for (const { id, order } of items) {
      const [updated] = await db
        .update(menuItems)
        .set({ order, updatedAt: new Date() })
        .where(eq(menuItems.id, id))
        .returning();
      if (updated) {
        updatedItems.push(updated);
      }
    }
    
    return await this.getAllMenuItems();
  }

  // ==================== Website Settings Methods ====================

  async getWebsiteSettings(): Promise<WebsiteSettings> {
    try {
      const [settings] = await db.select().from(websiteSettings)
        .where(eq(websiteSettings.id, 1))
        .limit(1);
      
      if (!settings) {
        // Create default settings if none exist
        const [newSettings] = await db.insert(websiteSettings)
          .values({ id: 1 })
          .returning();
        return newSettings;
      }
      
      return settings;
    } catch (error) {
      console.error('Error fetching website settings:', error);
      throw error;
    }
  }

  async updateWebsiteSettings(settings: Partial<InsertWebsiteSettings>): Promise<WebsiteSettings> {
    try {
      const [updated] = await db
        .update(websiteSettings)
        .set({
          ...settings,
          updatedAt: new Date()
        })
        .where(eq(websiteSettings.id, 1))
        .returning();
      
      if (!updated) {
        throw new Error('Website settings not found');
      }
      
      return updated;
    } catch (error) {
      console.error('Error updating website settings:', error);
      throw error;
    }
  }

  // Speech Settings methods
  async getSpeechSettings(): Promise<SpeechSettings> {
    const settings = await db.select().from(speechSettings).limit(1);
    
    if (settings.length === 0) {
      // Create default speech settings
      const defaultSettings: InsertSpeechSettings = {
        enabled: true,
        apiKey: process.env.ASSEMBLYAI_API_KEY || '',
        language: 'en',
        autoStop: true,
        autoStopDuration: 10,
        enhancedAccuracy: true,
        punctuation: true,
        formatText: true,
        wordBoost: [
          'food', 'nutrition', 'ingredients', 'product', 'brand',
          'organic', 'protein', 'carbs', 'calories', 'vitamins',
          'dairy', 'gluten', 'sugar', 'sodium', 'fiber'
        ],
        customWords: '',
        confidenceThreshold: 0.5,
        maxRecordingDuration: 30,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true,
      };
      
      const created = await db.insert(speechSettings).values(defaultSettings).returning();
      return created[0];
    }
    
    // Decrypt API key for display
    const setting = settings[0];
    if (setting.apiKey && this.isEncrypted(setting.apiKey)) {
      try {
        setting.apiKey = decryptPII(setting.apiKey);
      } catch (error) {
        console.warn('Failed to decrypt API key, using encrypted value');
      }
    }
    
    return setting;
  }

  async updateSpeechSettings(updates: Partial<InsertSpeechSettings>): Promise<SpeechSettings> {
    const existing = await this.getSpeechSettings();
    
    // Encrypt API key if provided
    const encryptedUpdates = { ...updates };
    if (updates.apiKey !== undefined) {
      encryptedUpdates.apiKey = updates.apiKey ? encryptPII(updates.apiKey) : null;
    }
    
    const updatedSettings = await db
      .update(speechSettings)
      .set({
        ...encryptedUpdates,
        updatedAt: new Date(),
      })
      .where(eq(speechSettings.id, existing.id))
      .returning();
    
    // Decrypt API key for return value
    const setting = updatedSettings[0];
    if (setting.apiKey && this.isEncrypted(setting.apiKey)) {
      try {
        setting.apiKey = decryptPII(setting.apiKey);
      } catch (error) {
        console.warn('Failed to decrypt API key for return value');
      }
    }
    
    return setting;
  }

  async resetSpeechSettingsToDefaults(): Promise<SpeechSettings> {
    const existing = await this.getSpeechSettings();
    
    const defaultSettings: Partial<InsertSpeechSettings> = {
      enabled: true,
      language: 'en',
      autoStop: true,
      autoStopDuration: 10,
      enhancedAccuracy: true,
      punctuation: true,
      formatText: true,
      wordBoost: [
        'food', 'nutrition', 'ingredients', 'product', 'brand',
        'organic', 'protein', 'carbs', 'calories', 'vitamins',
        'dairy', 'gluten', 'sugar', 'sodium', 'fiber'
      ],
      customWords: '',
      confidenceThreshold: 0.5,
      maxRecordingDuration: 30,
      sampleRate: 16000,
      echoCancellation: true,
      noiseSuppression: true,
    };
    
    const updatedSettings = await db
      .update(speechSettings)
      .set({
        ...defaultSettings,
        updatedAt: new Date(),
      })
      .where(eq(speechSettings.id, existing.id))
      .returning();
    
    return updatedSettings[0];
  }

  // User onboarding methods
  async getUserOnboarding(userId: number): Promise<UserOnboarding | undefined> {
    const [onboarding] = await db
      .select()
      .from(userOnboarding)
      .where(eq(userOnboarding.userId, userId));
    
    // The Drizzle ORM should automatically map database columns to camelCase properties
    // If this is not happening, the onboarding object should already have the correct structure
    return onboarding || undefined;
  }

  async createUserOnboarding(onboarding: InsertUserOnboarding): Promise<UserOnboarding> {
    const [created] = await db
      .insert(userOnboarding)
      .values({...onboarding, userId: onboarding.userId!})
      .returning();
    
    return created;
  }

  async updateUserOnboarding(userId: number, updates: Partial<InsertUserOnboarding>): Promise<UserOnboarding | undefined> {
    const [updated] = await db
      .update(userOnboarding)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(userOnboarding.userId, userId))
      .returning();
    
    return updated || undefined;
  }

  async markOnboardingComplete(userId: number): Promise<boolean> {
    // Update onboarding table
    const [onboardingResult] = await db
      .update(userOnboarding)
      .set({
        isCompleted: true,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(userOnboarding.userId, userId))
      .returning();

    // Update user table
    const [userResult] = await db
      .update(users)
      .set({
        onboardingCompleted: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();

    return !!(onboardingResult && userResult);
  }

  // Rewarding System Settings methods
  async getRewardingSystemSettings(): Promise<RewardingSystemSettings> {
    const [settings] = await db.select().from(rewardingSystemSettings).limit(1);
    
    if (!settings) {
      // Initialize with defaults if no settings exist
      return await this.initializeDefaultRewardingSystemSettings();
    }
    
    return settings;
  }

  async updateRewardingSystemSettings(updates: Partial<InsertRewardingSystemSettings>): Promise<RewardingSystemSettings> {
    // First try to update existing settings
    const [updated] = await db
      .update(rewardingSystemSettings)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .returning();

    if (updated) {
      return updated;
    }

    // If no existing settings, create new ones with the updates
    const [created] = await db
      .insert(rewardingSystemSettings)
      .values({
        ...updates,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    return created;
  }

  async initializeDefaultRewardingSystemSettings(): Promise<RewardingSystemSettings> {
    const [existing] = await db.select().from(rewardingSystemSettings).limit(1);
    
    if (existing) {
      return existing;
    }

    const [created] = await db
      .insert(rewardingSystemSettings)
      .values({
        enabled: false,
        pointsPerProduct: 10,
        pointsPerReview: 20,
        pointsPerReferral: 50,
        minRedemptionPoints: 100,
        enabledRewards: [],
        rewardMultiplier: 1.0,
        bonusPointsEnabled: false,
        dailyPointsLimit: 500,
        weeklyPointsLimit: 2000,
        monthlyPointsLimit: 8000,
        expirationDays: 365,
        levelSystemEnabled: false,
        notifications: true,
        description: "Earn points by adding products, writing reviews, and referring friends!",
        termsAndConditions: "Points expire after 365 days. Minimum redemption is 100 points.",
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    return created;
  }

  // Calendar Entries methods
  async createCalendarEntry(entry: InsertCalendarEntry): Promise<CalendarEntry> {
    const [calendarEntry] = await db
      .insert(calendarEntries)
      .values({
        ...entry,
        // Calculate end date if not provided
        endDate: entry.endDate || this.calculateEndDate(entry.startDate, entry.duration || 7)
      })
      .returning();
    return calendarEntry;
  }

  async getCalendarEntriesByUser(userId: number): Promise<CalendarEntry[]> {
    return db
      .select()
      .from(calendarEntries)
      .where(eq(calendarEntries.userId, userId))
      .orderBy(desc(calendarEntries.startDate));
  }

  async getCalendarEntries(userId: number): Promise<CalendarEntry[]> {
    return this.getCalendarEntriesByUser(userId);
  }

  async getCalendarEntriesByUserAndDateRange(userId: number, startDate: string, endDate: string): Promise<CalendarEntry[]> {
    return db
      .select()
      .from(calendarEntries)
      .where(
        and(
          eq(calendarEntries.userId, userId),
          sql`${calendarEntries.startDate} <= ${endDate}`,
          sql`${calendarEntries.endDate} >= ${startDate}`
        )
      )
      .orderBy(calendarEntries.startDate);
  }

  async getCalendarEntryById(id: number): Promise<CalendarEntry | undefined> {
    const [entry] = await db
      .select()
      .from(calendarEntries)
      .where(eq(calendarEntries.id, id));
    return entry;
  }

  async updateCalendarEntry(id: number, updates: Partial<InsertCalendarEntry>): Promise<CalendarEntry | undefined> {
    const [updatedEntry] = await db
      .update(calendarEntries)
      .set({
        ...updates,
        // Recalculate end date if start date or duration changed
        endDate: updates.startDate || updates.duration 
          ? this.calculateEndDate(updates.startDate || '', updates.duration || 7)
          : undefined,
        updatedAt: new Date()
      })
      .where(eq(calendarEntries.id, id))
      .returning();
    return updatedEntry;
  }

  async deleteCalendarEntry(id: number, userId?: number): Promise<boolean> {
    const conditions = userId 
      ? and(eq(calendarEntries.id, id), eq(calendarEntries.userId, userId))
      : eq(calendarEntries.id, id);

    const result = await db
      .delete(calendarEntries)
      .where(conditions);
    
    return result.rowCount ? result.rowCount > 0 : false;
  }

  async getActiveCalendarEntries(userId: number): Promise<CalendarEntry[]> {
    return db
      .select()
      .from(calendarEntries)
      .where(
        and(
          eq(calendarEntries.userId, userId),
          eq(calendarEntries.status, 'active')
        )
      )
      .orderBy(calendarEntries.startDate);
  }

  // Helper method to calculate end date
  private calculateEndDate(startDate: string, duration: number): string {
    if (!startDate) return '';
    const start = new Date(startDate);
    start.setDate(start.getDate() + duration - 1); // duration includes start date
    return start.toISOString().split('T')[0];
  }

  // Schedule Generation History methods
  async createScheduleGenHistory(entry: InsertScheduleGenHistory): Promise<ScheduleGenHistory> {
    const [historyEntry] = await db
      .insert(scheduleGenHistory)
      .values(entry)
      .returning();
    return historyEntry;
  }

  async getScheduleGenHistoryByUser(userId: number): Promise<ScheduleGenHistory[]> {
    return db
      .select()
      .from(scheduleGenHistory)
      .where(eq(scheduleGenHistory.userId, userId))
      .orderBy(desc(scheduleGenHistory.createdAt));
  }

  async getScheduleGenHistoryById(id: number): Promise<ScheduleGenHistory | undefined> {
    const [entry] = await db
      .select()
      .from(scheduleGenHistory)
      .where(eq(scheduleGenHistory.id, id));
    return entry;
  }

  async getSuccessfulScheduleGenerations(userId: number): Promise<ScheduleGenHistory[]> {
    return db
      .select()
      .from(scheduleGenHistory)
      .where(
        and(
          eq(scheduleGenHistory.userId, userId),
          eq(scheduleGenHistory.status, 'success')
        )
      )
      .orderBy(desc(scheduleGenHistory.createdAt));
  }

  async getScheduleGenHistoryByCalendarEntry(calendarEntryId: number): Promise<ScheduleGenHistory | undefined> {
    const [entry] = await db
      .select()
      .from(scheduleGenHistory)
      .where(eq(scheduleGenHistory.calendarEntryId, calendarEntryId));
    return entry;
  }

  // AI Configuration methods
  async getAiConfiguration(): Promise<AiConfiguration | undefined> {
    const [config] = await db
      .select()
      .from(aiConfiguration)
      .limit(1);
    return config;
  }

  async createDefaultAiConfiguration(): Promise<AiConfiguration> {
    const [config] = await db
      .insert(aiConfiguration)
      .values({
        analysisAiModel: "gpt-4o",
        analysisAiTemperature: 0.3,
        analysisAiMaxTokens: 1500,
        analysisAiSystemPrompt: "You are a professional nutritionist and food analysis expert. Analyze food products and ingredients to provide accurate processing scores, nutritional insights, and health recommendations.",
        analysisAiEnabled: true
      })
      .returning();
    return config;
  }

  async updateAiConfiguration(updates: Partial<InsertAiConfiguration>, updatedBy?: number): Promise<AiConfiguration | undefined> {
    // Get existing config or create one if it doesn't exist
    let existingConfig = await this.getAiConfiguration();
    if (!existingConfig) {
      existingConfig = await this.createDefaultAiConfiguration();
    }

    const [updatedConfig] = await db
      .update(aiConfiguration)
      .set({
        ...updates,
        updatedBy,
        updatedAt: new Date()
      })
      .where(eq(aiConfiguration.id, existingConfig.id))
      .returning();
    return updatedConfig;
  }

  async getOrCreateAiConfiguration(): Promise<AiConfiguration> {
    let config = await this.getAiConfiguration();
    if (!config) {
      config = await this.createDefaultAiConfiguration();
    }
    return config;
  }

  // User Meal Times methods
  async getUserMealTimes(userId: number): Promise<UserMealTimes | undefined> {
    const [mealTimes] = await db
      .select()
      .from(userMealTimes)
      .where(eq(userMealTimes.userId, userId));
    return mealTimes;
  }

  async createUserMealTimes(mealTimesData: InsertUserMealTimes): Promise<UserMealTimes> {
    const [mealTimes] = await db
      .insert(userMealTimes)
      .values(mealTimesData)
      .returning();
    return mealTimes;
  }

  async updateUserMealTimes(userId: number, updates: Partial<InsertUserMealTimes>): Promise<UserMealTimes | undefined> {
    const [updatedMealTimes] = await db
      .update(userMealTimes)
      .set({
        ...updates,
        updatedAt: new Date()
      })
      .where(eq(userMealTimes.userId, userId))
      .returning();
    return updatedMealTimes;
  }

  // Prompt History methods
  async createPromptHistory(entry: InsertPromptHistory): Promise<PromptHistory> {
    const [promptEntry] = await db
      .insert(promptHistory)
      .values(entry)
      .returning();
    return promptEntry;
  }

  async getPromptHistoryByUser(userId: number, limit: number = 50): Promise<PromptHistory[]> {
    return db
      .select()
      .from(promptHistory)
      .where(eq(promptHistory.userId, userId))
      .orderBy(desc(promptHistory.createdAt))
      .limit(limit);
  }

  async getPromptHistoryByFeature(feature: string, limit: number = 100): Promise<PromptHistory[]> {
    return db
      .select()
      .from(promptHistory)
      .where(eq(promptHistory.feature, feature))
      .orderBy(desc(promptHistory.createdAt))
      .limit(limit);
  }

  async getPromptHistoryStats(): Promise<{
    totalPrompts: number;
    totalTokensUsed: number;
    avgResponseTime: number;
    modelUsage: Record<string, number>;
    featureUsage: Record<string, number>;
  }> {
    const [totalPromptsResult] = await db
      .select({ count: sql`count(*)` })
      .from(promptHistory);

    const [totalTokensResult] = await db
      .select({ sum: sql`sum(${promptHistory.tokensUsed})` })
      .from(promptHistory)
      .where(isNotNull(promptHistory.tokensUsed));

    const [avgTimeResult] = await db
      .select({ avg: sql`avg(${promptHistory.generationTimeMs})` })
      .from(promptHistory)
      .where(isNotNull(promptHistory.generationTimeMs));

    const modelUsageResults = await db
      .select({ 
        model: promptHistory.aiModel, 
        count: sql`count(*)` 
      })
      .from(promptHistory)
      .groupBy(promptHistory.aiModel);

    const featureUsageResults = await db
      .select({ 
        feature: promptHistory.feature, 
        count: sql`count(*)` 
      })
      .from(promptHistory)
      .groupBy(promptHistory.feature);

    const modelUsage: Record<string, number> = {};
    modelUsageResults.forEach(result => {
      modelUsage[result.model] = Number(result.count);
    });

    const featureUsage: Record<string, number> = {};
    featureUsageResults.forEach(result => {
      featureUsage[result.feature] = Number(result.count);
    });

    return {
      totalPrompts: Number(totalPromptsResult.count),
      totalTokensUsed: Number(totalTokensResult.sum) || 0,
      avgResponseTime: Number(avgTimeResult.avg) || 0,
      modelUsage,
      featureUsage
    };
  }

  // ==================== Release Management Methods ====================

  async getAllReleases(): Promise<Release[]> {
    return await db.select().from(releases)
      .orderBy(desc(releases.createdAt));
  }

  async getPublishedReleases(): Promise<Release[]> {
    return await db.select().from(releases)
      .where(and(
        eq(releases.status, 'published'),
        eq(releases.isPublic, true)
      ))
      .orderBy(desc(releases.releaseDate));
  }

  async getFeaturedReleases(): Promise<Release[]> {
    return await db.select().from(releases)
      .where(and(
        eq(releases.status, 'published'),
        eq(releases.isPublic, true),
        eq(releases.isFeatured, true)
      ))
      .orderBy(desc(releases.releaseDate))
      .limit(5);
  }

  async getReleaseById(id: number): Promise<Release | undefined> {
    const [release] = await db.select().from(releases)
      .where(eq(releases.id, id))
      .limit(1);
    return release || undefined;
  }

  async getReleaseByVersion(version: string): Promise<Release | undefined> {
    const [release] = await db.select().from(releases)
      .where(eq(releases.version, version))
      .limit(1);
    return release || undefined;
  }

  async getRecentReleases(limit: number = 10): Promise<Release[]> {
    return await db.select().from(releases)
      .where(and(
        eq(releases.status, 'published'),
        eq(releases.isPublic, true)
      ))
      .orderBy(desc(releases.releaseDate))
      .limit(limit);
  }

  async createRelease(release: InsertRelease): Promise<Release> {
    const [newRelease] = await db.insert(releases)
      .values(release)
      .returning();
    return newRelease;
  }

  async updateRelease(id: number, updates: Partial<InsertRelease>): Promise<Release | undefined> {
    const [updated] = await db
      .update(releases)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(releases.id, id))
      .returning();
    return updated || undefined;
  }

  async deleteRelease(id: number): Promise<boolean> {
    const result = await db.delete(releases)
      .where(eq(releases.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  async publishRelease(id: number, publishedBy: number): Promise<Release | undefined> {
    const [updated] = await db
      .update(releases)
      .set({
        status: 'published',
        publishedAt: new Date(),
        publishedBy,
        updatedAt: new Date()
      })
      .where(eq(releases.id, id))
      .returning();
    return updated || undefined;
  }

  async unpublishRelease(id: number): Promise<Release | undefined> {
    const [updated] = await db
      .update(releases)
      .set({
        status: 'draft',
        updatedAt: new Date()
      })
      .where(eq(releases.id, id))
      .returning();
    return updated || undefined;
  }

  async archiveRelease(id: number): Promise<Release | undefined> {
    const [updated] = await db
      .update(releases)
      .set({
        status: 'archived',
        updatedAt: new Date()
      })
      .where(eq(releases.id, id))
      .returning();
    return updated || undefined;
  }

  async getReleasesByType(type: string): Promise<Release[]> {
    return await db.select().from(releases)
      .where(and(
        eq(releases.type, type),
        eq(releases.status, 'published'),
        eq(releases.isPublic, true)
      ))
      .orderBy(desc(releases.releaseDate));
  }

  async getReleasesByPriority(priority: string): Promise<Release[]> {
    return await db.select().from(releases)
      .where(and(
        eq(releases.priority, priority),
        eq(releases.status, 'published'),
        eq(releases.isPublic, true)
      ))
      .orderBy(desc(releases.releaseDate));
  }

  async markReleaseNotificationSent(id: number): Promise<Release | undefined> {
    const [updated] = await db
      .update(releases)
      .set({
        notificationSent: true,
        notificationSentAt: new Date(),
        updatedAt: new Date()
      })
      .where(eq(releases.id, id))
      .returning();
    return updated || undefined;
  }

  // Weight Entry methods implementation
  async createWeightEntry(entry: InsertUserWeightEntry): Promise<UserWeightEntry> {
    const entryWithUserId = {
      ...entry,
      userId: entry.userId!
    };
    
    const [weightEntry] = await db
      .insert(userWeightEntries)
      .values(entryWithUserId)
      .returning();
    
    // Update user's current weight in onboarding if available
    if (weightEntry.weight) {
      await this.updateUserCurrentWeight(weightEntry.userId, weightEntry.weight);
    }
    
    return weightEntry;
  }

  async getWeightEntriesByUser(userId: number): Promise<UserWeightEntry[]> {
    return await db
      .select()
      .from(userWeightEntries)
      .where(eq(userWeightEntries.userId, userId))
      .orderBy(desc(userWeightEntries.recordedAt));
  }

  async getRecentWeightEntries(userId: number, limit: number): Promise<UserWeightEntry[]> {
    return await db
      .select()
      .from(userWeightEntries)
      .where(eq(userWeightEntries.userId, userId))
      .orderBy(desc(userWeightEntries.recordedAt))
      .limit(limit);
  }

  async getLatestWeightEntry(userId: number): Promise<UserWeightEntry | undefined> {
    const [entry] = await db
      .select()
      .from(userWeightEntries)
      .where(eq(userWeightEntries.userId, userId))
      .orderBy(desc(userWeightEntries.recordedAt))
      .limit(1);
    return entry || undefined;
  }

  async updateWeightEntry(id: number, updates: Partial<InsertUserWeightEntry>, _sourceCollection?: string): Promise<UserWeightEntry | undefined> {
    const updateData = {
      ...updates,
      updatedAt: new Date()
    };
    
    const [updated] = await db
      .update(userWeightEntries)
      .set(updateData)
      .where(eq(userWeightEntries.id, id))
      .returning();
    return updated || undefined;
  }

  async deleteWeightEntry(id: number, userId: number, _sourceCollection?: string): Promise<boolean> {
    const result = await db
      .delete(userWeightEntries)
      .where(and(
        eq(userWeightEntries.id, id),
        eq(userWeightEntries.userId, userId)
      ));
    return (result.rowCount ?? 0) > 0;
  }

  async updateUserCurrentWeight(userId: number, weight: number): Promise<boolean> {
    try {
      // Update weight in user onboarding if exists
      const onboardingExists = await db
        .select({ id: userOnboarding.id })
        .from(userOnboarding)
        .where(eq(userOnboarding.userId, userId))
        .limit(1);

      if (onboardingExists.length > 0) {
        await db
          .update(userOnboarding)
          .set({ 
            weight: weight,
            updatedAt: new Date() 
          })
          .where(eq(userOnboarding.userId, userId));
      }
      
      return true;
    } catch (error) {
      console.error('Error updating user current weight:', error);
      return false;
    }
  }

  // ==================== Recipe Search History Methods ====================

  async createRecipeSearchHistory(entry: InsertRecipeSearchHistory): Promise<RecipeSearchHistory> {
    try {
      const [created] = await db
        .insert(recipeSearchHistory)
        .values(entry)
        .returning();
      
      return created;
    } catch (error) {
      console.error('Error creating recipe search history:', error);
      throw error;
    }
  }

  async getRecipeSearchHistoryByUser(userId: number, limit = 50): Promise<RecipeSearchHistory[]> {
    try {
      return await db
        .select()
        .from(recipeSearchHistory)
        .where(eq(recipeSearchHistory.userId, userId))
        .orderBy(desc(recipeSearchHistory.createdAt))
        .limit(limit);
    } catch (error) {
      console.error('Error fetching recipe search history:', error);
      throw error;
    }
  }

  async getRecipeSearchHistoryById(id: number): Promise<RecipeSearchHistory | undefined> {
    try {
      const [entry] = await db
        .select()
        .from(recipeSearchHistory)
        .where(eq(recipeSearchHistory.id, id))
        .limit(1);
      
      return entry || undefined;
    } catch (error) {
      console.error('Error fetching recipe search history by ID:', error);
      throw error;
    }
  }

  async deleteRecipeSearchHistory(id: number, userId?: number): Promise<boolean> {
    try {
      const whereConditions = userId
        ? and(eq(recipeSearchHistory.id, id), eq(recipeSearchHistory.userId, userId))
        : eq(recipeSearchHistory.id, id);

      const result = await db
        .delete(recipeSearchHistory)
        .where(whereConditions);
      
      return (result.rowCount ?? 0) > 0;
    } catch (error) {
      console.error('Error deleting recipe search history:', error);
      throw error;
    }
  }

  async getRecentRecipeSearchHistory(userId: number, limit: number): Promise<RecipeSearchHistory[]> {
    try {
      return await db
        .select()
        .from(recipeSearchHistory)
        .where(eq(recipeSearchHistory.userId, userId))
        .orderBy(desc(recipeSearchHistory.createdAt))
        .limit(limit);
    } catch (error) {
      console.error('Error fetching recent recipe search history:', error);
      throw error;
    }
  }

  // ==================== Recipes Database Methods ====================

  async saveRecipeToDatabase(recipeData: InsertRecipe): Promise<Recipe> {
    try {
      // Try to find existing recipe first
      const existingRecipe = await this.getRecipeByIdAndSource(recipeData.recipeId, recipeData.source);
      
      if (existingRecipe) {
        // Update search count and last searched time for existing recipe
        const [updated] = await db
          .update(recipes)
          .set({
            searchCount: sql`${recipes.searchCount} + 1`,
            lastSearched: new Date(),
            updatedAt: new Date()
          })
          .where(and(
            eq(recipes.recipeId, recipeData.recipeId),
            eq(recipes.source, recipeData.source)
          ))
          .returning();
        
        return updated;
      } else {
        // Insert new recipe
        const [created] = await db
          .insert(recipes)
          .values(recipeData)
          .returning();
        
        return created;
      }
    } catch (error) {
      console.error('Error saving recipe to database:', error);
      throw error;
    }
  }

  async getRecipeByIdAndSource(recipeId: string, source: string): Promise<Recipe | undefined> {
    try {
      const [recipe] = await db
        .select()
        .from(recipes)
        .where(and(
          eq(recipes.recipeId, recipeId),
          eq(recipes.source, source)
        ))
        .limit(1);
      
      return recipe || undefined;
    } catch (error) {
      console.error('Error fetching recipe by ID and source:', error);
      throw error;
    }
  }

  async getAllRecipes(limit = 100, offset = 0): Promise<Recipe[]> {
    try {
      return await db
        .select()
        .from(recipes)
        .orderBy(desc(recipes.lastSearched))
        .limit(limit)
        .offset(offset);
    } catch (error) {
      console.error('Error fetching all recipes:', error);
      throw error;
    }
  }

  async getRecipesByCategory(category: string): Promise<Recipe[]> {
    try {
      return await db
        .select()
        .from(recipes)
        .where(eq(recipes.category, category))
        .orderBy(desc(recipes.lastSearched));
    } catch (error) {
      console.error('Error fetching recipes by category:', error);
      throw error;
    }
  }

  async getRecipesByCuisine(cuisine: string): Promise<Recipe[]> {
    try {
      return await db
        .select()
        .from(recipes)
        .where(eq(recipes.cuisine, cuisine))
        .orderBy(desc(recipes.lastSearched));
    } catch (error) {
      console.error('Error fetching recipes by cuisine:', error);
      throw error;
    }
  }

  async searchRecipesInDatabase(query: string, limit = 50): Promise<Recipe[]> {
    try {
      return await db
        .select()
        .from(recipes)
        .where(
          or(
            sql`${recipes.title} ILIKE ${`%${query}%`}`,
            sql`${recipes.description} ILIKE ${`%${query}%`}`,
            sql`array_to_string(${recipes.ingredients}, ' ') ILIKE ${`%${query}%`}`
          )
        )
        .orderBy(desc(recipes.searchCount), desc(recipes.lastSearched))
        .limit(limit);
    } catch (error) {
      console.error('Error searching recipes in database:', error);
      throw error;
    }
  }

  async getRecipeStats(): Promise<{ totalRecipes: number; totalSearches: number; uniqueSources: number }> {
    try {
      const [stats] = await db
        .select({
          totalRecipes: sql<number>`count(*)`,
          totalSearches: sql<number>`sum(${recipes.searchCount})`,
          uniqueSources: sql<number>`count(distinct ${recipes.source})`
        })
        .from(recipes);
      
      return stats || { totalRecipes: 0, totalSearches: 0, uniqueSources: 0 };
    } catch (error) {
      console.error('Error fetching recipe stats:', error);
      return { totalRecipes: 0, totalSearches: 0, uniqueSources: 0 };
    }
  }

  // ==================== Saved Recipes Methods ====================

  async saveRecipe(savedRecipe: InsertSavedRecipe): Promise<SavedRecipe> {
    try {
      const [created] = await db
        .insert(savedRecipes)
        .values(savedRecipe)
        .returning();
      
      return created;
    } catch (error) {
      console.error('Error saving recipe:', error);
      throw error;
    }
  }

  async getSavedRecipesByUser(userId: number): Promise<SavedRecipe[]> {
    try {
      return await db
        .select()
        .from(savedRecipes)
        .where(eq(savedRecipes.userId, userId))
        .orderBy(desc(savedRecipes.createdAt));
    } catch (error) {
      console.error('Error fetching saved recipes:', error);
      throw error;
    }
  }

  async getSavedRecipeById(id: number, userId: number): Promise<SavedRecipe | undefined> {
    try {
      const [recipe] = await db
        .select()
        .from(savedRecipes)
        .where(and(eq(savedRecipes.id, id), eq(savedRecipes.userId, userId)))
        .limit(1);
      
      return recipe || undefined;
    } catch (error) {
      console.error('Error fetching saved recipe by ID:', error);
      throw error;
    }
  }

  async updateSavedRecipe(id: number, userId: number, updates: Partial<InsertSavedRecipe>): Promise<SavedRecipe | undefined> {
    try {
      const [updated] = await db
        .update(savedRecipes)
        .set({ ...updates, updatedAt: new Date() })
        .where(and(eq(savedRecipes.id, id), eq(savedRecipes.userId, userId)))
        .returning();
      
      return updated || undefined;
    } catch (error) {
      console.error('Error updating saved recipe:', error);
      throw error;
    }
  }

  async deleteSavedRecipe(id: number, userId: number): Promise<boolean> {
    try {
      const result = await db
        .delete(savedRecipes)
        .where(and(eq(savedRecipes.id, id), eq(savedRecipes.userId, userId)));
      
      return (result.rowCount ?? 0) > 0;
    } catch (error) {
      console.error('Error deleting saved recipe:', error);
      throw error;
    }
  }

  async isRecipeSaved(userId: number, recipeId: string): Promise<boolean> {
    try {
      const [recipe] = await db
        .select({ id: savedRecipes.id })
        .from(savedRecipes)
        .where(and(eq(savedRecipes.userId, userId), eq(savedRecipes.recipeId, recipeId)))
        .limit(1);
      
      return !!recipe;
    } catch (error) {
      console.error('Error checking if recipe is saved:', error);
      return false;
    }
  }

  async getSavedRecipeByUserAndRecipeId(userId: number, recipeId: string): Promise<SavedRecipe | undefined> {
    try {
      const [recipe] = await db
        .select()
        .from(savedRecipes)
        .where(and(eq(savedRecipes.userId, userId), eq(savedRecipes.recipeId, recipeId)))
        .limit(1);
      
      return recipe || undefined;
    } catch (error) {
      console.error('Error fetching saved recipe by user and recipe ID:', error);
      throw error;
    }
  }

  // Food Database API History methods
  async saveFoodDatabaseApiHistory(apiHistory: InsertFoodDatabaseApiHistory): Promise<FoodDatabaseApiHistory> {
    const [created] = await db
      .insert(foodDatabaseApiHistory)
      .values(apiHistory)
      .returning();
    return created;
  }

  async getFoodDatabaseApiHistory(searchSessionId: string): Promise<FoodDatabaseApiHistory[]> {
    return await db
      .select()
      .from(foodDatabaseApiHistory)
      .where(eq(foodDatabaseApiHistory.searchSessionId, searchSessionId))
      .orderBy(foodDatabaseApiHistory.apiOrder);
  }

  async getFoodDatabaseApiHistoryByBarcode(barcode: string, limit: number = 50): Promise<FoodDatabaseApiHistory[]> {
    return await db
      .select()
      .from(foodDatabaseApiHistory)
      .where(eq(foodDatabaseApiHistory.barcode, barcode))
      .orderBy(desc(foodDatabaseApiHistory.createdAt))
      .limit(limit);
  }

  async getApiPerformanceStats(apiName?: string, days: number = 30): Promise<{
    totalCalls: number;
    successRate: number;
    averageResponseTime: number;
    dataFoundRate: number;
  }> {
    const pastDate = new Date();
    pastDate.setDate(pastDate.getDate() - days);

    let query = db
      .select({
        totalCalls: sql<number>`count(*)`,
        successfulCalls: sql<number>`sum(case when ${foodDatabaseApiHistory.success} then 1 else 0 end)`,
        dataFoundCalls: sql<number>`sum(case when ${foodDatabaseApiHistory.dataFound} then 1 else 0 end)`,
        totalResponseTime: sql<number>`sum(coalesce(${foodDatabaseApiHistory.responseTimeMs}, 0))`,
        responseTimes: sql<number>`count(case when ${foodDatabaseApiHistory.responseTimeMs} is not null then 1 end)`,
      })
      .from(foodDatabaseApiHistory)
      .where(sql`${foodDatabaseApiHistory.createdAt} >= ${pastDate}`);

    if (apiName) {
      query = query.$dynamic().where(eq(foodDatabaseApiHistory.apiName, apiName));
    }

    const [result] = await query;

    const totalCalls = result.totalCalls || 0;
    const successRate = totalCalls > 0 ? (result.successfulCalls / totalCalls) * 100 : 0;
    const dataFoundRate = totalCalls > 0 ? (result.dataFoundCalls / totalCalls) * 100 : 0;
    const averageResponseTime = result.responseTimes > 0 ? result.totalResponseTime / result.responseTimes : 0;

    return {
      totalCalls,
      successRate,
      averageResponseTime,
      dataFoundRate,
    };
  }
}

/**
 * PostgreSQL-only storage retained for migration and rollback utilities. The
 * application request path imports `runtime-storage.ts`, which has no
 * PostgreSQL dependency.
 */
export const storage: IStorage = new DatabaseStorage();
