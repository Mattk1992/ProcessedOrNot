/**
 * Firestore implementation of the storage contract.  Documents deliberately
 * use the PostgreSQL table names and retain their numeric `id` fields so that
 * callers (and existing exported data) do not need to know about Firestore
 * document ids.
 */
import type { IStorage } from "./storage";
import { hashPassword, verifyPassword, generateEmailVerificationToken, generateSearchId } from "./lib/auth";
import { decryptEmail, decryptPII, decryptSearchData, encryptEmail, encryptPII, encryptSearchData, hashForSearch } from "./lib/encryption";
import * as firestoreHelpers from "./firestore";

type Row = Record<string, any>;
const H: any = firestoreHelpers as any;

export class FirestoreStorage implements IStorage {
  private get db(): any {
    // getFirestoreDb is lazy, so merely importing this storage does not
    // require Firebase credentials (important for PostgreSQL-only tooling).
    return H.getFirestoreDb?.() ?? H.firestore ?? H.db ?? H.default;
  }

  /** Firestore does not accept undefined values, functions, or NaN. */
  private serialize(value: any): any {
    if (H.sanitizeForFirestore) return H.sanitizeForFirestore(value);
    if (value === undefined || typeof value === "function") return undefined;
    if (value === null || value instanceof Date || typeof value !== "object") {
      return typeof value === "number" && !Number.isFinite(value) ? null : value;
    }
    if (Array.isArray(value)) return value.map((v) => this.serialize(v)).filter((v) => v !== undefined);
    return Object.fromEntries(Object.entries(value).flatMap(([k, v]) => {
      const encoded = this.serialize(v);
      return encoded === undefined ? [] : [[k, encoded]];
    }));
  }

  private deserialize(value: any): any {
    if (H.firestoreTimestampsToDates) return H.firestoreTimestampsToDates(value);
    if (value === null || value === undefined || typeof value !== "object") return value;
    if (typeof value.toDate === "function") return value.toDate();
    if (Array.isArray(value)) return value.map((v) => this.deserialize(v));
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, this.deserialize(v)]));
  }

  private col(table: string): any { return this.db.collection(table); }
  private ref(table: string, id: number | string): any { return this.col(table).doc(String(id)); }
  private row(snapshot: any): Row | undefined {
    return snapshot?.exists ? this.deserialize(snapshot.data()) : undefined;
  }
  private async all(table: string): Promise<Row[]> {
    const snapshot = await this.col(table).get();
    return snapshot.docs.map((d: any) => this.row(d)!).filter(Boolean);
  }
  private async find(table: string, predicate: (row: Row) => boolean): Promise<Row | undefined> {
    return (await this.all(table)).find(predicate);
  }
  private async list(table: string, predicate: (row: Row) => boolean = () => true): Promise<Row[]> {
    return (await this.all(table)).filter(predicate);
  }
  private async nextId(table: string): Promise<number> {
    const counter = this.ref("__counters__", table);
    return this.db.runTransaction(async (tx: any) => {
      const current = this.row(await tx.get(counter))?.value ?? 0;
      const value = Number(current) + 1;
      tx.set(counter, { value }, { merge: true });
      return value;
    });
  }
  private async insert(table: string, data: Row, unique: string[] = []): Promise<Row> {
    const id = await this.nextId(table);
    const record = this.serialize({ ...data, id, createdAt: data.createdAt ?? new Date(), updatedAt: data.updatedAt ?? new Date() });
    await this.db.runTransaction(async (tx: any) => {
      const existing = await tx.get(this.col(table));
      for (const field of unique) {
        if (record[field] != null && existing.docs.some((d: any) => this.row(d)?.[field] === record[field])) {
          throw new Error(`${table}.${field} must be unique`);
        }
      }
      tx.create(this.ref(table, id), record);
    });
    return this.deserialize(record);
  }
  private async update(table: string, id: number, changes: Row): Promise<Row | undefined> {
    const ref = this.ref(table, id);
    return this.db.runTransaction(async (tx: any) => {
      const before = this.row(await tx.get(ref));
      if (!before) return undefined;
      const next = this.serialize({ ...changes, updatedAt: new Date() });
      tx.set(ref, next, { merge: true });
      return this.deserialize({ ...before, ...next });
    });
  }
  private async remove(table: string, id: number): Promise<boolean> {
    const ref = this.ref(table, id);
    return this.db.runTransaction(async (tx: any) => {
      if (!this.row(await tx.get(ref))) return false;
      tx.delete(ref); return true;
    });
  }
  private ordered(rows: Row[], field = "createdAt", desc = true, limit?: number): Row[] {
    const out = [...rows].sort((a, b) => (new Date(a[field] ?? 0).getTime() - new Date(b[field] ?? 0).getTime()) * (desc ? -1 : 1));
    return limit === undefined ? out : out.slice(0, limit);
  }
  private search(rows: Row[], query: string, fields: string[]): Row[] {
    const tokens = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    return rows.filter((r) => {
      const text = fields.map((f) => String(r[f] ?? "").toLocaleLowerCase()).join(" ");
      return tokens.every((token) => text.split(/\s+/).some((word) => word.startsWith(token)));
    });
  }
  private decryptUser(user: any): any {
    if (!user) return user;
    const encrypted = (value: any) => typeof value === "string" && /^[0-9a-f]{32}/i.test(value);
    return { ...user, email: encrypted(user.email) ? (decryptEmail(user.email) || user.email) : user.email,
      firstName: encrypted(user.firstName) ? (decryptPII(user.firstName) || user.firstName) : user.firstName,
      lastName: encrypted(user.lastName) ? (decryptPII(user.lastName) || user.lastName) : user.lastName };
  }
  private async singleton(table: string, updates?: Row): Promise<any> {
    const existing = await this.find(table, () => true);
    if (existing) return updates ? this.update(table, existing.id, updates) : existing;
    return this.insert(table, updates ?? {});
  }

  async getUserById(id: number): Promise<any> { return this.decryptUser(await this.find("users", r => r.id === id)); }
  async getUserByUsername(username: string): Promise<any> { return this.decryptUser(await this.find("users", r => r.username === username)); }
  async getUserByEmail(email: string): Promise<any> { return this.decryptUser(await this.find("users", r => r.emailHash === hashForSearch(email))); }
  async getUserByUsernameOrEmail(value: string): Promise<any> {
    const byUsername = await this.getUserByUsername(value);
    return byUsername ?? (value.includes("@") ? this.getUserByEmail(value) : undefined);
  }
  async createUser(user: any): Promise<any> {
    const record = await this.insert("users", { username: user.username, email: encryptEmail(user.email), emailHash: hashForSearch(user.email),
      passwordHash: await hashPassword(user.password), firstName: encryptPII(user.firstName), lastName: encryptPII(user.lastName),
      timezone: user.timezone ?? null, language: user.language ?? null, accountType: "Regular", isEmailVerified: false,
      emailVerificationToken: generateEmailVerificationToken(), onboardingCompleted: false, dailyCaloriesGoal: 2000 }, ["username", "emailHash"]);
    return this.decryptUser(record);
  }
  async updateUser(id: number, updates: any): Promise<any> {
    const stored = { ...updates };
    if (typeof stored.email === "string") {
      stored.email = encryptEmail(stored.email);
      stored.emailHash = hashForSearch(updates.email);
    }
    if (typeof stored.firstName === "string") stored.firstName = encryptPII(stored.firstName);
    if (typeof stored.lastName === "string") stored.lastName = encryptPII(stored.lastName);
    return this.decryptUser(await this.update("users", id, stored));
  }
  async verifyUserCredentials(login: string, password: string): Promise<any> { const u = await this.getUserByUsernameOrEmail(login); if (!u || !(await verifyPassword(password, u.passwordHash))) return null; await this.update("users", u.id, { lastLoginAt: new Date() }); return u; }
  async changePassword(id: number, current: string, next: string): Promise<boolean> { const u = await this.getUserById(id); if (!u || !(await verifyPassword(current, u.passwordHash))) return false; return !!await this.update("users", id, { passwordHash: await hashPassword(next) }); }
  async setPasswordResetToken(email: string, token: string): Promise<boolean> { const u = await this.getUserByEmail(email); return !!u && !!await this.update("users", u.id, { passwordResetToken: token, passwordResetExpires: new Date(Date.now() + 3600000) }); }
  async getUserByPasswordResetToken(token: string): Promise<any> { const u = await this.find("users", r => r.passwordResetToken === token); return u && new Date(u.passwordResetExpires).getTime() > Date.now() ? this.decryptUser(u) : undefined; }
  async resetPassword(token: string, password: string): Promise<boolean> { const u = await this.getUserByPasswordResetToken(token); return !!u && !!await this.update("users", u.id, { passwordHash: await hashPassword(password), passwordResetToken: null, passwordResetExpires: null }); }
  async verifyEmail(token: string): Promise<boolean> { const u = await this.find("users", r => r.emailVerificationToken === token); return !!u && !!await this.update("users", u.id, { isEmailVerified: true, emailVerificationToken: null }); }
  async updateUserAccountType(id: number, type: string): Promise<any> { return this.decryptUser(await this.update("users", id, { accountType: type })); }
  async getUsersByAccountType(type: string): Promise<any[]> { return (await this.list("users", r => r.accountType === type)).map(x => this.decryptUser(x)); }
  async getAllUsers(): Promise<any[]> { return (await this.all("users")).map(x => this.decryptUser(x)); }
  async getAdminUsers(): Promise<any[]> { return this.getUsersByAccountType("Admin"); }
  async getAdminStats(): Promise<any> { const users = await this.all("users"), products = await this.all("products"), week = Date.now() - 604800000; return { totalUsers: users.length, adminUsers: users.filter(x=>x.accountType==="Admin").length, regularUsers: users.filter(x=>x.accountType==="Regular").length, verifiedUsers: users.filter(x=>x.isEmailVerified).length, totalProducts: products.length, recentRegistrations: users.filter(x=>new Date(x.createdAt).getTime()>week).length }; }

  async getProductByBarcode(v:string):Promise<any>{return this.find("products",r=>r.barcode===v)} async createProduct(v:any):Promise<any>{return this.insert("products",v,["barcode"])} async updateProduct(v:string,x:any):Promise<any>{const r=await this.getProductByBarcode(v);return r&&this.update("products",r.id,x)} async updateProductByBarcode(v:string,x:any):Promise<any>{return this.updateProduct(v,x)} async updateProductWithAIInsights(v:string,x:any):Promise<any>{return this.updateProduct(v,x)} async getProductsWithoutGlycemicIndex():Promise<any[]>{return this.list("products",r=>r.glycemicIndex==null)} async getAllProducts(l?:number,o=0):Promise<any[]>{return (await this.ordered(await this.all("products"),"id",false)).slice(o,l===undefined?undefined:o+l)} async searchProducts(q:string,l=20):Promise<any[]>{return this.search(await this.all("products"),q,["barcode","productName","brands","ingredientsText"]).slice(0,l)} async deleteProduct(v:string):Promise<boolean>{const r=await this.getProductByBarcode(v);return !!r&&this.remove("products",r.id)} async getProductCount():Promise<number>{return (await this.all("products")).length}
  async getFoodDataCentralBrandedFoodByFdcId(v:number):Promise<any>{return this.find("food_data_central_branded_foods",r=>r.fdcId===v)} async getFoodDataCentralBrandedFoodByGtinUpc(v:string):Promise<any>{return this.find("food_data_central_branded_foods",r=>r.gtinUpc===v)} async createFoodDataCentralBrandedFood(v:any):Promise<any>{return this.insert("food_data_central_branded_foods",v,["fdcId","gtinUpc"])} async updateFoodDataCentralBrandedFood(v:number,x:any):Promise<any>{const r=await this.getFoodDataCentralBrandedFoodByFdcId(v);return r&&this.update("food_data_central_branded_foods",r.id,x)} async deleteFoodDataCentralBrandedFood(v:number):Promise<boolean>{const r=await this.getFoodDataCentralBrandedFoodByFdcId(v);return !!r&&this.remove("food_data_central_branded_foods",r.id)} async getAllFoodDataCentralBrandedFoods():Promise<any[]>{return this.all("food_data_central_branded_foods")} async searchFoodDataCentralBrandedFoods(q:string):Promise<any[]>{return this.search(await this.all("food_data_central_branded_foods"),q,["brandOwner","brandName","description","gtinUpc"])} async bulkInsertFoodDataCentralBrandedFoods(v:any[]):Promise<any[]>{return Promise.all(v.map(x=>this.createFoodDataCentralBrandedFood(x)))}
  async saveFoodDatabaseApiHistory(v:any):Promise<any>{return this.insert("food_database_api_history",v)} async getFoodDatabaseApiHistory(v:string):Promise<any[]>{return this.ordered(await this.list("food_database_api_history",r=>r.searchSessionId===v))} async getFoodDatabaseApiHistoryByBarcode(v:string,l=50):Promise<any[]>{return this.ordered(await this.list("food_database_api_history",r=>r.barcode===v),"createdAt",true,l)} async getApiPerformanceStats(api?:string,days=30):Promise<any>{const cutoff=Date.now()-days*86400000, a=(await this.list("food_database_api_history",r=>(!api||r.apiName===api)&&new Date(r.createdAt).getTime()>=cutoff));const n=a.length||1;return{totalCalls:a.length,successRate:a.filter(r=>r.success).length/n*100,averageResponseTime:a.reduce((s,r)=>s+(r.responseTimeMs||0),0)/n,dataFoundRate:a.filter(r=>r.dataFound).length/n*100}}
  async createSearchHistory(v:any):Promise<any>{return this.insert("search_history",{...v,searchInput:encryptSearchData(v.searchInput) },["searchId"])} private decryptSearch(r:any):any{return r?{...r,searchInput:decryptSearchData(r.searchInput)}:r} async getSearchHistoryBySearchId(v:string):Promise<any>{return this.decryptSearch(await this.find("search_history",r=>r.searchId===v))} async getSearchHistoryById(id:number,u:number):Promise<any>{return this.decryptSearch(await this.find("search_history",r=>r.id===id&&r.userId===u))} async getSearchHistoryByInput(v:string):Promise<any>{return this.decryptSearch(await this.find("search_history",r=>decryptSearchData(r.searchInput)===v))} async getAllSearchHistory():Promise<any[]>{return (await this.all("search_history")).map(x=>this.decryptSearch(x))} async getRecentSearchHistory(l=50):Promise<any[]>{return (await this.ordered(await this.all("search_history"),"createdAt",true,l)).map(x=>this.decryptSearch(x))} async getUserSearchHistory(u:number,l=50):Promise<any[]>{return (await this.ordered(await this.list("search_history",r=>r.userId===u),"createdAt",true,l)).map(x=>this.decryptSearch(x))} async createSearchHistoryWithResult(input:string,type:string,p?:any,error?:string,source?:string):Promise<any>{return this.createSearchHistory({searchId:generateSearchId(),searchInput:input,searchInputType:type,resultFound:!!p,lookupSource:source??null,errorMessage:error??null,...(p?{productBarcode:p.barcode,productName:p.productName,productBrands:p.brands,productImageUrl:p.imageUrl,productNutriments:p.nutriments}: {})})} async updateSearchHistoryWithAIInsights(v:string,x:any):Promise<any>{const r=await this.find("search_history",r=>r.searchId===v);return r&&this.update("search_history",r.id,x)} async updateSearchHistoryWithCarbonFootprint(v:string,x:any):Promise<boolean>{const rows=await this.list("search_history",r=>r.productBarcode===v);await Promise.all(rows.map(r=>this.update("search_history",r.id,x)));return rows.length>0} async clearAllSearchHistory():Promise<void>{await Promise.all((await this.all("search_history")).map(r=>this.remove("search_history",r.id)))}
  async getAdminSetting(k:string):Promise<any>{return this.find("admin_settings",r=>r.settingKey===k)} async getAllAdminSettings():Promise<any[]>{return this.all("admin_settings")} async getAdminSettingsByCategory(c:string):Promise<any[]>{return this.list("admin_settings",r=>r.category===c)} async createAdminSetting(x:any):Promise<any>{return this.insert("admin_settings",x,["settingKey"])} async updateAdminSetting(k:string,v:string):Promise<any>{const r=await this.getAdminSetting(k);return r&&this.update("admin_settings",r.id,{settingValue:v})} async deleteAdminSetting(k:string):Promise<boolean>{const r=await this.getAdminSetting(k);return !!r&&this.remove("admin_settings",r.id)} async initializeDefaultSettings():Promise<void>{}
  async getUserSetting(u:number,k:string):Promise<any>{return this.find("user_settings",r=>r.userId===u&&r.settingKey===k)} async getUserSettings(u:number):Promise<any[]>{return this.list("user_settings",r=>r.userId===u)} async createUserSetting(x:any):Promise<any>{return this.insert("user_settings",x)} async updateUserSetting(u:number,k:string,v:string):Promise<any>{const r=await this.getUserSetting(u,k);return r&&this.update("user_settings",r.id,{settingValue:v})} async deleteUserSetting(u:number,k:string):Promise<boolean>{const r=await this.getUserSetting(u,k);return !!r&&this.remove("user_settings",r.id)} async upsertUserSetting(u:number,k:string,v:string):Promise<any>{return await this.updateUserSetting(u,k,v)??this.createUserSetting({userId:u,settingKey:k,settingValue:v})}
  async getMediaById(id:number):Promise<any>{return this.find("media",r=>r.id===id)} async getMediaByFilename(x:string):Promise<any>{return this.find("media",r=>r.filename===x)} async createMedia(x:any):Promise<any>{return this.insert("media",x)} async updateMedia(id:number,x:any):Promise<any>{return this.update("media",id,x)} async deleteMedia(id:number):Promise<boolean>{return this.remove("media",id)} async getMediaByUser(u:number):Promise<any[]>{return this.list("media",r=>r.uploadedBy===u)} async getPublicMedia():Promise<any[]>{return this.list("media",r=>r.isPublic&&r.isActive)} async getMediaByType(x:string):Promise<any[]>{return this.list("media",r=>r.mediaType===x)} async getMediaByTags(x:string[]):Promise<any[]>{return this.list("media",r=>x.every(t=>(r.tags??[]).includes(t)))}
  async getNotificationById(id:number):Promise<any>{return this.find("notifications",r=>r.id===id)} async getNotificationsByUser(u:number):Promise<any[]>{return this.ordered(await this.list("notifications",r=>r.userId===u))} async getUnreadNotificationsByUser(u:number):Promise<any[]>{return this.ordered(await this.list("notifications",r=>r.userId===u&&!r.isRead&&!r.isArchived))} async getUnreadNotificationCount(u:number):Promise<number>{return (await this.getUnreadNotificationsByUser(u)).length} async createNotification(x:any):Promise<any>{return this.insert("notifications",{isRead:false,isArchived:false,...x})} async markNotificationAsRead(id:number):Promise<any>{return this.update("notifications",id,{isRead:true})} async markNotificationAsUnread(id:number):Promise<any>{return this.update("notifications",id,{isRead:false})} async markAllNotificationsAsRead(u:number):Promise<void>{await Promise.all((await this.list("notifications",r=>r.userId===u)).map(r=>this.update("notifications",r.id,{isRead:true})))} async archiveNotification(id:number):Promise<any>{return this.update("notifications",id,{isArchived:true})} async deleteNotification(id:number):Promise<boolean>{return this.remove("notifications",id)} async deleteAllNotifications(u:number):Promise<void>{await Promise.all((await this.list("notifications",r=>r.userId===u)).map(r=>this.remove("notifications",r.id)))}
  async getBlogPostById(id:number):Promise<any>{return this.find("blog_posts",r=>r.id===id)} async getBlogPostBySlug(s:string):Promise<any>{return this.find("blog_posts",r=>r.slug===s)} async getAllBlogPosts():Promise<any[]>{return this.ordered(await this.all("blog_posts"))} async getPublishedBlogPosts():Promise<any[]>{return this.ordered(await this.list("blog_posts",r=>r.isPublished))} async getBlogPostsByAuthor(a:number):Promise<any[]>{return this.list("blog_posts",r=>r.authorId===a)} async getBlogPostsByTag(t:string):Promise<any[]>{return this.list("blog_posts",r=>(r.tags??[]).includes(t))} async createBlogPost(x:any):Promise<any>{return this.insert("blog_posts",x,["slug"])} async updateBlogPost(id:number,x:any):Promise<any>{return this.update("blog_posts",id,x)} async deleteBlogPost(id:number):Promise<boolean>{return this.remove("blog_posts",id)} async incrementViewCount(id:number):Promise<void>{const r=await this.getBlogPostById(id);if(r)await this.update("blog_posts",id,{viewCount:(r.viewCount??0)+1})} async searchBlogPosts(q:string):Promise<any[]>{return this.search(await this.all("blog_posts"),q,["title","excerpt","content"])}
  async createDiaryEntry(x:any):Promise<any>{return this.insert("diary_entries",x)} async updateDiaryEntry(id:number,x:any):Promise<any>{return this.update("diary_entries",id,x)} async deleteDiaryEntry(id:number,u?:number):Promise<boolean>{const r=await this.find("diary_entries",r=>r.id===id&&(!u||r.userId===u));return !!r&&this.remove("diary_entries",id)} async getDiaryEntriesByUser(u:number):Promise<any[]>{return this.ordered(await this.list("diary_entries",r=>r.userId===u),"date",true)} async getDiaryEntriesByUserAndDate(u:number,d:string):Promise<any[]>{return this.list("diary_entries",r=>r.userId===u&&r.date===d)} async getRecentDiaryEntries(u:number,l:number):Promise<any[]>{return this.ordered(await this.list("diary_entries",r=>r.userId===u),"date",true,l)} async getDiaryEntries(u:number,d?:string,l?:number):Promise<any[]>{return this.ordered(await this.list("diary_entries",r=>r.userId===u&&(!d||r.date===d)),"date",true,l)}
  async createDataChangeRequest(x:any):Promise<any>{return this.insert("data_change_requests",x)} async getDataChangeRequestsByUser(u:number):Promise<any[]>{return this.list("data_change_requests",r=>r.userId===u)} async getAllDataChangeRequests():Promise<any[]>{return this.all("data_change_requests")} async getDataChangeRequestsByStatus(s:string):Promise<any[]>{return this.list("data_change_requests",r=>r.status===s)} async getDataChangeRequestById(id:number):Promise<any>{return this.find("data_change_requests",r=>r.id===id)} async updateDataChangeRequest(id:number,x:any):Promise<any>{return this.update("data_change_requests",id,x)} async approveDataChangeRequest(id:number,b:number,c?:string):Promise<any>{return this.updateDataChangeRequest(id,{status:"approved",reviewedBy:b,reviewComments:c??null,reviewedAt:new Date()})} async rejectDataChangeRequest(id:number,b:number,c?:string):Promise<any>{return this.updateDataChangeRequest(id,{status:"rejected",reviewedBy:b,reviewComments:c??null,reviewedAt:new Date()})}
  async createUserGoals(x:any):Promise<any>{return this.insert("user_goals",x)} async updateUserGoals(u:number,x:any):Promise<any>{const r=await this.getUserGoals(u);return r&&this.update("user_goals",r.id,x)} async getUserGoals(u:number):Promise<any>{return this.find("user_goals",r=>r.userId===u)} async createUserProfile(x:any):Promise<any>{return this.insert("user_profiles",x)} async updateUserProfile(u:number,x:any):Promise<any>{const r=await this.getUserProfile(u);return r&&this.update("user_profiles",r.id,x)} async getUserProfile(u:number):Promise<any>{return this.find("user_profiles",r=>r.userId===u)}
  async createWeightEntry(x:any):Promise<any>{return this.insert("user_weight_entries",x)} async getWeightEntriesByUser(u:number):Promise<any[]>{return this.ordered(await this.list("user_weight_entries",r=>r.userId===u),"entryDate",false)} async getRecentWeightEntries(u:number,l:number):Promise<any[]>{return this.ordered(await this.list("user_weight_entries",r=>r.userId===u),"entryDate",true,l)} async getLatestWeightEntry(u:number):Promise<any>{return (await this.getRecentWeightEntries(u,1))[0]} async updateWeightEntry(id:number,x:any):Promise<any>{return this.update("user_weight_entries",id,x)} async deleteWeightEntry(id:number,u:number):Promise<boolean>{const r=await this.find("user_weight_entries",r=>r.id===id&&r.userId===u);return !!r&&this.remove("user_weight_entries",id)} async updateUserCurrentWeight(u:number,w:number):Promise<boolean>{return !!await this.updateUserProfile(u,{currentWeight:w})} async getDailyNutritionProgress(u:number,d:string):Promise<any>{const a=await this.getDiaryEntriesByUserAndDate(u,d),sum=(k:string)=>a.reduce((n,r)=>n+Number(r[k]??r.nutriments?.[k]??0),0);return{calories:sum("calories"),fat:sum("fat"),carbs:sum("carbs"),proteins:sum("proteins"),salt:sum("salt"),fiber:sum("fiber"),averageProcessingScore:a.length?sum("processingScore")/a.length:0,entriesCount:a.length}}
  async getAllProductDatabases():Promise<any[]>{return this.ordered(await this.all("product_databases"),"priority",false)} async getProductDatabaseById(id:number):Promise<any>{return this.find("product_databases",r=>r.id===id)} async getProductDatabaseByName(n:string):Promise<any>{return this.find("product_databases",r=>r.databaseName===n)} async createProductDatabase(x:any):Promise<any>{return this.insert("product_databases",x,["databaseName","priority"])} async updateProductDatabase(id:number,x:any):Promise<any>{return this.update("product_databases",id,x)} async deleteProductDatabase(id:number):Promise<boolean>{return this.remove("product_databases",id)} async reorderProductDatabases(x:any[]):Promise<any[]>{await Promise.all(x.map(r=>this.update("product_databases",r.id,{priority:r.priority})));return this.getAllProductDatabases()} async testProductDatabase(id:number,barcode:string):Promise<any>{const database=await this.getProductDatabaseById(id);if(!database)throw new Error("Product database not found");return{database,barcode,success:false,message:"Firestore storage does not perform external API calls"}} async testAllProductDatabases(barcode:string):Promise<any[]>{return Promise.all((await this.getAllProductDatabases()).map(x=>this.testProductDatabase(x.id,barcode)))} async initializeDefaultProductDatabases():Promise<any[]>{return this.getAllProductDatabases()}
  async logDeviceIdentifier(x:any):Promise<any>{const old=await this.getDeviceIdentifierByHash(x.identifierHash);return old?this.update("device_identifiers",old.id,{...x,lastSeen:new Date(),visitCount:(old.visitCount??0)+1}):this.insert("device_identifiers",{...x,firstSeen:new Date(),lastSeen:new Date(),visitCount:1,isActive:true},["identifierHash"])} async getDeviceIdentifierByHash(h:string):Promise<any>{return this.find("device_identifiers",r=>r.identifierHash===h)} async updateDeviceLastSeen(h:string):Promise<void>{const x=await this.getDeviceIdentifierByHash(h);if(x)await this.update("device_identifiers",x.id,{lastSeen:new Date(),visitCount:(x.visitCount??0)+1})} async getDeviceAnalytics():Promise<any>{const x=await this.all("device_identifiers");return{totalDevices:x.length,activeDevices:x.filter(r=>r.isActive).length,platforms:x.reduce((a,r)=>({...a,[r.platform??"unknown"]:(a[r.platform??"unknown"]??0)+1}),{})}}
  async getCameraSettings():Promise<any>{return this.singleton("camera_settings")} async updateCameraSettings(x:any):Promise<any>{return this.singleton("camera_settings",x)} async resetCameraSettingsToDefaults():Promise<any>{const r=await this.getCameraSettings();return this.update("camera_settings",r.id,{})} async getUserCameraSettings(u:number):Promise<any>{return (await this.find("user_camera_settings",r=>r.userId===u))??this.createUserCameraSettings(u)} async createUserCameraSettings(u:number,x:any={}):Promise<any>{return this.insert("user_camera_settings",{userId:u,...x})} async updateUserCameraSettings(u:number,x:any):Promise<any>{const r=await this.getUserCameraSettings(u);return this.update("user_camera_settings",r.id,x)} async resetUserCameraSettingsToDefaults(u:number):Promise<any>{const r=await this.getUserCameraSettings(u);return this.update("user_camera_settings",r.id,{})}
  async getAllMenuItems():Promise<any[]>{return this.ordered(await this.all("menu_items"),"order",false)} async getMenuItemById(id:number):Promise<any>{return this.find("menu_items",r=>r.id===id)} async createMenuItem(x:any):Promise<any>{return this.insert("menu_items",x)} async updateMenuItem(id:number,x:any):Promise<any>{return this.update("menu_items",id,x)} async deleteMenuItem(id:number):Promise<void>{await this.remove("menu_items",id)} async reorderMenuItems(x:any[]):Promise<any[]>{await Promise.all(x.map(r=>this.update("menu_items",r.id,{order:r.order})));return this.getAllMenuItems()} async getWebsiteSettings():Promise<any>{return this.singleton("website_settings")} async updateWebsiteSettings(x:any):Promise<any>{return this.singleton("website_settings",x)} async getSpeechSettings():Promise<any>{return this.singleton("speech_settings")} async updateSpeechSettings(x:any):Promise<any>{return this.singleton("speech_settings",x)} async resetSpeechSettingsToDefaults():Promise<any>{const r=await this.getSpeechSettings();return this.update("speech_settings",r.id,{})}
  async getUserOnboarding(u:number):Promise<any>{return this.find("user_onboarding",r=>r.userId===u)} async createUserOnboarding(x:any):Promise<any>{return this.insert("user_onboarding",x)} async updateUserOnboarding(u:number,x:any):Promise<any>{const r=await this.getUserOnboarding(u);return r&&this.update("user_onboarding",r.id,x)} async markOnboardingComplete(u:number):Promise<boolean>{return !!await this.updateUser(u,{onboardingCompleted:true})} async getRewardingSystemSettings():Promise<any>{return this.singleton("rewarding_system_settings")} async updateRewardingSystemSettings(x:any):Promise<any>{return this.singleton("rewarding_system_settings",x)} async initializeDefaultRewardingSystemSettings():Promise<any>{return this.getRewardingSystemSettings()}
  async getAllReleases():Promise<any[]>{return this.ordered(await this.all("releases"))} async getPublishedReleases():Promise<any[]>{return this.list("releases",r=>r.isPublished)} async getFeaturedReleases():Promise<any[]>{return this.list("releases",r=>r.isFeatured)} async getReleaseById(id:number):Promise<any>{return this.find("releases",r=>r.id===id)} async getReleaseByVersion(v:string):Promise<any>{return this.find("releases",r=>r.version===v)} async getRecentReleases(l:number):Promise<any[]>{return this.ordered(await this.all("releases"),"createdAt",true,l)} async createRelease(x:any):Promise<any>{return this.insert("releases",x,["version"])} async updateRelease(id:number,x:any):Promise<any>{return this.update("releases",id,x)} async deleteRelease(id:number):Promise<boolean>{return this.remove("releases",id)} async publishRelease(id:number,u:number):Promise<any>{return this.update("releases",id,{isPublished:true,publishedBy:u,publishedAt:new Date()})} async unpublishRelease(id:number):Promise<any>{return this.update("releases",id,{isPublished:false})} async archiveRelease(id:number):Promise<any>{return this.update("releases",id,{isArchived:true})} async getReleasesByType(x:string):Promise<any[]>{return this.list("releases",r=>r.type===x)} async getReleasesByPriority(x:string):Promise<any[]>{return this.list("releases",r=>r.priority===x)} async markReleaseNotificationSent(id:number):Promise<any>{return this.update("releases",id,{notificationSent:true,notificationSentAt:new Date()})}
  async createCalendarEntry(x:any):Promise<any>{return this.insert("calendar_entries",x)} async getCalendarEntriesByUser(u:number):Promise<any[]>{return this.list("calendar_entries",r=>r.userId===u)} async getCalendarEntriesByUserAndDateRange(u:number,a:string,b:string):Promise<any[]>{return this.list("calendar_entries",r=>r.userId===u&&r.date>=a&&r.date<=b)} async getCalendarEntryById(id:number):Promise<any>{return this.find("calendar_entries",r=>r.id===id)} async updateCalendarEntry(id:number,x:any):Promise<any>{return this.update("calendar_entries",id,x)} async deleteCalendarEntry(id:number,u?:number):Promise<boolean>{const r=await this.find("calendar_entries",r=>r.id===id&&(!u||r.userId===u));return !!r&&this.remove("calendar_entries",id)} async getActiveCalendarEntries(u:number):Promise<any[]>{return this.list("calendar_entries",r=>r.userId===u&&r.isActive!==false)}
  async getUserMealTimes(u:number):Promise<any>{return this.find("user_meal_times",r=>r.userId===u)} async createUserMealTimes(x:any):Promise<any>{return this.insert("user_meal_times",x)} async updateUserMealTimes(u:number,x:any):Promise<any>{const r=await this.getUserMealTimes(u);return r&&this.update("user_meal_times",r.id,x)}
  async createPromptHistory(x:any):Promise<any>{return this.insert("prompt_history",x)} async getPromptHistoryByUser(u:number,l=50):Promise<any[]>{return this.ordered(await this.list("prompt_history",r=>r.userId===u),"createdAt",true,l)} async getPromptHistoryByFeature(f:string,l=50):Promise<any[]>{return this.ordered(await this.list("prompt_history",r=>r.feature===f),"createdAt",true,l)} async getPromptHistoryStats():Promise<any>{const a=await this.all("prompt_history"), count=(k:string)=>a.reduce((o,r)=>({...o,[r[k]??"unknown"]:(o[r[k]??"unknown"]??0)+1}),{});return{totalPrompts:a.length,totalTokensUsed:a.reduce((n,r)=>n+(r.tokensUsed??0),0),avgResponseTime:a.length?a.reduce((n,r)=>n+(r.responseTimeMs??0),0)/a.length:0,modelUsage:count("model"),featureUsage:count("feature")}}
  async createRecipeSearchHistory(x:any):Promise<any>{return this.insert("recipe_search_history",x)} async getRecipeSearchHistoryByUser(u:number,l=50):Promise<any[]>{return this.ordered(await this.list("recipe_search_history",r=>r.userId===u),"createdAt",true,l)} async getRecipeSearchHistoryById(id:number):Promise<any>{return this.find("recipe_search_history",r=>r.id===id)} async deleteRecipeSearchHistory(id:number,u?:number):Promise<boolean>{const r=await this.find("recipe_search_history",r=>r.id===id&&(!u||r.userId===u));return !!r&&this.remove("recipe_search_history",id)} async getRecentRecipeSearchHistory(u:number,l:number):Promise<any[]>{return this.getRecipeSearchHistoryByUser(u,l)}
  async saveRecipe(x:any):Promise<any>{const found=await this.getSavedRecipeByUserAndRecipeId(x.userId,x.recipeId);return found??this.insert("saved_recipes",x)} async getSavedRecipesByUser(u:number):Promise<any[]>{return this.ordered(await this.list("saved_recipes",r=>r.userId===u))} async getSavedRecipeById(id:number,u:number):Promise<any>{return this.find("saved_recipes",r=>r.id===id&&r.userId===u)} async updateSavedRecipe(id:number,u:number,x:any):Promise<any>{const r=await this.getSavedRecipeById(id,u);return r&&this.update("saved_recipes",id,x)} async deleteSavedRecipe(id:number,u:number):Promise<boolean>{const r=await this.getSavedRecipeById(id,u);return !!r&&this.remove("saved_recipes",id)} async isRecipeSaved(u:number,id:string):Promise<boolean>{return !!await this.getSavedRecipeByUserAndRecipeId(u,id)} async getSavedRecipeByUserAndRecipeId(u:number,id:string):Promise<any>{return this.find("saved_recipes",r=>r.userId===u&&r.recipeId===id)}
}