/**
 * Firestore implementation of the storage contract.  Documents deliberately
 * use the PostgreSQL table names and retain their numeric `id` fields so that
 * callers (and existing exported data) do not need to know about Firestore
 * document ids.
 */
import type { IStorage } from "./storage";
import { FieldPath } from "firebase-admin/firestore";
import { hashPassword, verifyPassword, generateEmailVerificationToken, generateSearchId } from "./lib/auth";
import { decryptEmail, decryptPII, decryptSearchData, encryptEmail, encryptPII, encryptSearchData, hashForSearch } from "./lib/encryption";
import * as firestoreHelpers from "./firestore";

type Row = Record<string, any>;
const H: any = firestoreHelpers as any;
const RELEASE_DATE_SORT_SENTINEL = new Date("0001-01-01T00:00:00.000Z");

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
    if (H.firestoreTimestampsToDates) return this.stripInternalFields(H.firestoreTimestampsToDates(value));
    if (value === null || value === undefined || typeof value !== "object") return value;
    if (typeof value.toDate === "function") return value.toDate();
    if (Array.isArray(value)) return value.map((v) => this.deserialize(v));
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "releaseDateSort")
        .map(([key, nested]) => [key, this.deserialize(nested)]),
    );
  }

  private stripInternalFields(value: any): any {
    if (value === null || value === undefined || typeof value !== "object" || value instanceof Date) return value;
    if (Array.isArray(value)) return value.map((item) => this.stripInternalFields(item));
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "releaseDateSort")
        .map(([key, nested]) => [key, this.stripInternalFields(nested)]),
    );
  }

  private col(table: string): any { return this.db.collection(table); }
  private ref(table: string, id: number | string): any { return this.col(table).doc(String(id)); }
  private row(snapshot: any): Row | undefined {
    return snapshot?.exists ? this.deserialize(snapshot.data()) : undefined;
  }
  /**
   * Collection reads are cursor-paged to preserve PostgreSQL list semantics.
   * Firestore requires composite indexes for some combinations; that is
   * intentional: it is preferable to an accidental client-side table scan.
   */
  private async query(table: string, conditions: Array<[string, FirebaseFirestore.WhereFilterOp, any]> = [], options: {
    orderBy?: string; direction?: FirebaseFirestore.OrderByDirection; limit?: number; offset?: number; startAfter?: any;
  } = {}): Promise<Row[]> {
    const requestedLimit = options.limit === undefined
      ? undefined
      : Math.max(0, Math.floor(options.limit));
    if (requestedLimit === 0) return [];

    let base: any = this.col(table);
    for (const [field, op, value] of conditions) base = base.where(field, op, value);
    const direction = options.direction ?? "asc";
    if (options.orderBy) base = base.orderBy(options.orderBy, direction);
    base = base.orderBy(FieldPath.documentId(), options.orderBy ? direction : "asc");

    const rows: Row[] = [];
    let cursor = options.startAfter;
    let firstPage = true;
    while (requestedLimit === undefined || rows.length < requestedLimit) {
      const pageSize = Math.min(400, requestedLimit === undefined ? 400 : requestedLimit - rows.length);
      let page = base;
      if (cursor !== undefined) page = page.startAfter(cursor);
      if (firstPage && options.offset) page = page.offset(options.offset);
      const snapshot = await page.limit(pageSize).get();
      rows.push(...snapshot.docs.map((d: any) => this.row(d)!).filter(Boolean));
      if (snapshot.empty || snapshot.size < pageSize) break;
      cursor = snapshot.docs[snapshot.docs.length - 1];
      firstPage = false;
    }
    return rows;
  }
  private async one(table: string, conditions: Array<[string, FirebaseFirestore.WhereFilterOp, any]>): Promise<Row | undefined> {
    return (await this.query(table, conditions, { limit: 1 }))[0];
  }
  private async byId(table: string, id: number): Promise<Row | undefined> {
    return this.row(await this.ref(table, id).get());
  }
  private async count(table: string, conditions: Array<[string, FirebaseFirestore.WhereFilterOp, any]> = []): Promise<number> {
    let query: any = this.col(table);
    for (const [field, op, value] of conditions) query = query.where(field, op, value);
    const aggregate = await query.count().get();
    return Number(aggregate.data().count ?? 0);
  }
  private normalizedTokens(value: unknown): string[] {
    const seen: Record<string, true> = {};
    String(value ?? "").toLocaleLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim()
      .split(/\s+/).filter(Boolean).forEach((token) => {
        for (let i = 1; i <= Math.min(token.length, 32); i++) seen[token.slice(0, i)] = true;
      });
    return Object.keys(seen);
  }
  private withSearchTokens(table: string, data: Row): Row {
    const fields: Record<string, string[]> = {
      products: ["barcode", "productName", "brands", "ingredientsText"],
      fdc_branded_foods: ["brandOwner", "brandName", "description", "gtinUpc"],
      blog_posts: ["title", "excerpt", "content"],
    };
    return fields[table] ? { ...data, searchTokens: this.normalizedTokens(fields[table].map((f) => data[f]).join(" ")) } : data;
  }
  private withDerivedFields(table: string, data: Row): Row {
    return table === "releases"
      ? { ...data, releaseDateSort: data.releaseDate ?? RELEASE_DATE_SORT_SENTINEL }
      : data;
  }
  private async tokenSearch(table: string, text: string, fields: string[], limit = 20): Promise<Row[]> {
    const tokens = this.normalizedTokens(text).filter((t) => t.length >= 2);
    if (!tokens.length) return [];
    // array-contains supports one token; a bounded candidate set is then
    // ranked locally to retain prefix/all-term search semantics.
    const candidates = await this.query(table, [["searchTokens", "array-contains", tokens[0]]], { limit: Math.min(limit * 10, 500) });
    return this.search(candidates, text, fields).slice(0, limit);
  }
  private async nextId(table: string): Promise<number> {
    const counter = this.ref("system_counters", table);
    return this.db.runTransaction(async (tx: any) => {
      const current = this.row(await tx.get(counter))?.value ?? 0;
      const value = Number(current) + 1;
      tx.set(counter, { value }, { merge: true });
      return value;
    });
  }
  private async insert(table: string, data: Row, unique: string[] = []): Promise<Row> {
    const id = await this.nextId(table);
    const record = this.serialize(this.withDerivedFields(table, this.withSearchTokens(table, { ...data, id, createdAt: data.createdAt ?? new Date(), updatedAt: data.updatedAt ?? new Date() })));
    await this.db.runTransaction(async (tx: any) => {
      for (const field of unique) {
        if (record[field] != null && !(await tx.get(this.col(table).where(field, "==", record[field]).limit(1))).empty) {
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
      const merged = { ...before, ...changes, updatedAt: new Date() };
      if (table === "releases" && changes.releaseDate === undefined) merged.releaseDate = before.releaseDate;
      const next = this.serialize(this.withDerivedFields(table, this.withSearchTokens(table, merged)));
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
  private async mutateInBatches(
    table: string,
    conditions: Array<[string, FirebaseFirestore.WhereFilterOp, any]>,
    mutate: (batch: any, document: any) => void,
  ): Promise<number> {
    let base: any = this.col(table);
    for (const [field, op, value] of conditions) base = base.where(field, op, value);
    base = base.orderBy(FieldPath.documentId());

    let cursor: any;
    let affected = 0;
    while (true) {
      let page = base;
      if (cursor) page = page.startAfter(cursor);
      const snapshot = await page.limit(400).get();
      if (snapshot.empty) break;

      const batch = this.db.batch();
      for (const document of snapshot.docs) mutate(batch, document);
      await batch.commit();
      affected += snapshot.size;
      cursor = snapshot.docs[snapshot.docs.length - 1];
      if (snapshot.size < 400) break;
    }
    return affected;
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
    const existing = (await this.query(table, [], { orderBy: "id", limit: 1 }))[0];
    if (existing) return updates ? this.update(table, existing.id, updates) : existing;
    return this.insert(table, updates ?? {});
  }

  async getUserById(id: number): Promise<any> { return this.decryptUser(await this.byId("users", id)); }
  async getUser(id: number): Promise<any> { return this.getUserById(id); }
  async getUserByUsername(username: string): Promise<any> { return this.decryptUser(await this.one("users", [["username", "==", username]])); }
  async getUserByEmail(email: string): Promise<any> { return this.decryptUser(await this.one("users", [["emailHash", "==", hashForSearch(email)]])); }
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
  async getUserByPasswordResetToken(token: string): Promise<any> { const u = await this.one("users", [["passwordResetToken", "==", token]]); return u && new Date(u.passwordResetExpires).getTime() > Date.now() ? this.decryptUser(u) : undefined; }
  async resetPassword(token: string, password: string): Promise<boolean> { const u = await this.getUserByPasswordResetToken(token); return !!u && !!await this.update("users", u.id, { passwordHash: await hashPassword(password), passwordResetToken: null, passwordResetExpires: null }); }
  async verifyEmail(token: string): Promise<boolean> { const u = await this.one("users", [["emailVerificationToken", "==", token]]); return !!u && !!await this.update("users", u.id, { isEmailVerified: true, emailVerificationToken: null }); }
  async updateUserAccountType(id: number, type: string): Promise<any> { return this.decryptUser(await this.update("users", id, { accountType: type })); }
  async getUsersByAccountType(type: string): Promise<any[]> { return (await this.query("users", [["accountType", "==", type]], { orderBy: "createdAt" })).map(x => this.decryptUser(x)); }
  async getAllUsers(): Promise<any[]> { return (await this.query("users", [], { orderBy: "createdAt" })).map(x => this.decryptUser(x)); }
  async getAdminUsers(): Promise<any[]> { return this.getUsersByAccountType("Admin"); }
  async getAdminStats(): Promise<any> { const week = new Date(Date.now() - 604800000); const [totalUsers, adminUsers, regularUsers, verifiedUsers, totalProducts, recentRegistrations] = await Promise.all([this.count("users"),this.count("users",[["accountType","==","Admin"]]),this.count("users",[["accountType","==","Regular"]]),this.count("users",[["isEmailVerified","==",true]]),this.count("products"),this.count("users",[["createdAt",">",week]])]); return { totalUsers, adminUsers, regularUsers, verifiedUsers, totalProducts, recentRegistrations }; }

  async getProductByBarcode(v:string):Promise<any>{return this.one("products",[["barcode","==",v]])} async createProduct(v:any):Promise<any>{return this.insert("products",v,["barcode"])} async updateProduct(v:string,x:any):Promise<any>{const r=await this.getProductByBarcode(v);return r&&this.update("products",r.id,x)} async updateProductByBarcode(v:string,x:any):Promise<any>{return this.updateProduct(v,x)} async updateProductWithAIInsights(v:string,x:any):Promise<any>{return this.updateProduct(v,x)} async getProductsWithoutGlycemicIndex():Promise<any[]>{return this.query("products",[["glycemicIndex","==",null]],{orderBy:"id"})} async getAllProducts(l?:number,o=0):Promise<any[]>{return this.query("products",[],{orderBy:"id",limit:l,offset:o})} async searchProducts(q:string,l=20):Promise<any[]>{return this.tokenSearch("products",q,["barcode","productName","brands","ingredientsText"],l)} async deleteProduct(v:string):Promise<boolean>{const r=await this.getProductByBarcode(v);return !!r&&this.remove("products",r.id)} async getProductCount():Promise<number>{return this.count("products")}
  async getFoodDataCentralBrandedFoodByFdcId(v:number):Promise<any>{return this.one("fdc_branded_foods",[["fdcId","==",v]])} async getFoodDataCentralBrandedFoodByGtinUpc(v:string):Promise<any>{return this.one("fdc_branded_foods",[["gtinUpc","==",v]])} async createFoodDataCentralBrandedFood(v:any):Promise<any>{return this.insert("fdc_branded_foods",v,["fdcId","gtinUpc"])} async updateFoodDataCentralBrandedFood(v:number,x:any):Promise<any>{const r=await this.getFoodDataCentralBrandedFoodByFdcId(v);return r&&this.update("fdc_branded_foods",r.id,x)} async deleteFoodDataCentralBrandedFood(v:number):Promise<boolean>{const r=await this.getFoodDataCentralBrandedFoodByFdcId(v);return !!r&&this.remove("fdc_branded_foods",r.id)} async getAllFoodDataCentralBrandedFoods():Promise<any[]>{return this.query("fdc_branded_foods",[],{orderBy:"id"})} async searchFoodDataCentralBrandedFoods(q:string):Promise<any[]>{return this.tokenSearch("fdc_branded_foods",q,["brandOwner","brandName","description","gtinUpc"],50)} async bulkInsertFoodDataCentralBrandedFoods(v:any[]):Promise<any[]>{const inserted:any[]=[];for(let offset=0;offset<v.length;offset+=20){inserted.push(...await Promise.all(v.slice(offset,offset+20).map(x=>this.createFoodDataCentralBrandedFood(x))))}return inserted}
  async saveFoodDatabaseApiHistory(v:any):Promise<any>{return this.insert("food_database_api_history",v)} async getFoodDatabaseApiHistory(v:string):Promise<any[]>{return this.query("food_database_api_history",[["searchSessionId","==",v]],{orderBy:"createdAt",direction:"desc"})} async getFoodDatabaseApiHistoryByBarcode(v:string,l=50):Promise<any[]>{return this.query("food_database_api_history",[["barcode","==",v]],{orderBy:"createdAt",direction:"desc",limit:l})} async getApiPerformanceStats(api?:string,days=30):Promise<any>{const cutoff=new Date(Date.now()-days*86400000), c:Array<any>=[["createdAt",">=",cutoff]];if(api)c.push(["apiName","==",api]);const a=await this.query("food_database_api_history",c,{orderBy:"createdAt"});const n=a.length||1;return{totalCalls:a.length,successRate:a.filter(r=>r.success).length/n*100,averageResponseTime:a.reduce((s,r)=>s+(r.responseTimeMs||0),0)/n,dataFoundRate:a.filter(r=>r.dataFound).length/n*100}}
  async createSearchHistory(v:any):Promise<any>{return this.insert("search_history",{...v,searchInput:encryptSearchData(v.searchInput),searchInputHash:hashForSearch(v.searchInput) },["searchId"])} private decryptSearch(r:any):any{return r?{...r,searchInput:decryptSearchData(r.searchInput)}:r} async getSearchHistoryBySearchId(v:string):Promise<any>{return this.decryptSearch(await this.one("search_history",[["searchId","==",v]]))} async getSearchHistoryById(id:number,u:number):Promise<any>{const r=await this.byId("search_history",id);return this.decryptSearch(r?.userId===u?r:undefined)} async getSearchHistoryByInput(v:string):Promise<any>{return this.decryptSearch(await this.one("search_history",[["searchInputHash","==",hashForSearch(v)]]))} async getAllSearchHistory():Promise<any[]>{return (await this.query("search_history",[],{orderBy:"createdAt",direction:"desc"})).map(x=>this.decryptSearch(x))} async getRecentSearchHistory(l=50):Promise<any[]>{return (await this.query("search_history",[],{orderBy:"createdAt",direction:"desc",limit:l})).map(x=>this.decryptSearch(x))} async getUserSearchHistory(u:number,l=50):Promise<any[]>{return (await this.query("search_history",[["userId","==",u]],{orderBy:"createdAt",direction:"desc",limit:l})).map(x=>this.decryptSearch(x))} async createSearchHistoryWithResult(input:string,type:string,p?:any,error?:string,source?:string):Promise<any>{return this.createSearchHistory({searchId:generateSearchId(),searchInput:input,searchInputType:type,resultFound:!!p,lookupSource:source??null,errorMessage:error??null,...(p?{productBarcode:p.barcode,productName:p.productName,productBrands:p.brands,productImageUrl:p.imageUrl,productNutriments:p.nutriments}: {})})} async updateSearchHistoryWithAIInsights(v:string,x:any):Promise<any>{const r=await this.one("search_history",[["searchId","==",v]]);return r&&this.update("search_history",r.id,x)} async updateSearchHistoryWithCarbonFootprint(v:string,x:any):Promise<boolean>{const changes=this.serialize({...x,updatedAt:new Date()});return (await this.mutateInBatches("search_history",[["productBarcode","==",v]],(batch,document)=>batch.set(document.ref,changes,{merge:true})))>0} async clearAllSearchHistory():Promise<void>{await this.mutateInBatches("search_history",[],(batch,document)=>batch.delete(document.ref))}
  async getAdminSetting(k:string):Promise<any>{return this.one("admin_settings",[["settingKey","==",k]])} async getAllAdminSettings():Promise<any[]>{return this.query("admin_settings",[],{orderBy:"settingKey"})} async getAdminSettingsByCategory(c:string):Promise<any[]>{return this.query("admin_settings",[["category","==",c]],{orderBy:"settingKey"})} async createAdminSetting(x:any):Promise<any>{return this.insert("admin_settings",x,["settingKey"])} async updateAdminSetting(k:string,v:string):Promise<any>{const r=await this.getAdminSetting(k);return r&&this.update("admin_settings",r.id,{settingValue:v})} async deleteAdminSetting(k:string):Promise<boolean>{const r=await this.getAdminSetting(k);return !!r&&this.remove("admin_settings",r.id)} async initializeDefaultSettings():Promise<void>{}
  async getUserSetting(u:number,k:string):Promise<any>{return this.one("user_settings",[["userId","==",u],["settingKey","==",k]])} async getUserSettings(u:number):Promise<any[]>{return this.query("user_settings",[["userId","==",u]],{orderBy:"settingKey"})} async createUserSetting(x:any):Promise<any>{return this.insert("user_settings",x)} async updateUserSetting(u:number,k:string,v:string):Promise<any>{const r=await this.getUserSetting(u,k);return r&&this.update("user_settings",r.id,{settingValue:v})} async deleteUserSetting(u:number,k:string):Promise<boolean>{const r=await this.getUserSetting(u,k);return !!r&&this.remove("user_settings",r.id)} async upsertUserSetting(u:number,k:string,v:string):Promise<any>{return await this.updateUserSetting(u,k,v)??this.createUserSetting({userId:u,settingKey:k,settingValue:v})}
  async getMediaById(id:number):Promise<any>{return this.byId("media",id)} async getMediaByFilename(x:string):Promise<any>{return this.one("media",[["filename","==",x]])} async createMedia(x:any):Promise<any>{return this.insert("media",x)} async updateMedia(id:number,x:any):Promise<any>{return this.update("media",id,x)} async deleteMedia(id:number):Promise<boolean>{return this.remove("media",id)} async getMediaByUser(u:number):Promise<any[]>{return this.query("media",[["uploadedBy","==",u]],{orderBy:"createdAt",direction:"desc"})} async getPublicMedia():Promise<any[]>{return this.query("media",[["isPublic","==",true],["isActive","==",true]],{orderBy:"createdAt",direction:"desc"})} async getMediaByType(x:string):Promise<any[]>{return this.query("media",[["mediaType","==",x]],{orderBy:"createdAt",direction:"desc"})} async getMediaByTags(x:string[]):Promise<any[]>{if(!x.length)return[];const a=await this.query("media",[["tags","array-contains",x[0]]],{orderBy:"createdAt",direction:"desc"});return a.filter(r=>x.every(t=>(r.tags??[]).includes(t)))}
  async getNotificationById(id:number):Promise<any>{return this.byId("notifications",id)} async getNotificationsByUser(u:number):Promise<any[]>{return this.query("notifications",[["userId","==",u]],{orderBy:"createdAt",direction:"desc"})} async getUnreadNotificationsByUser(u:number):Promise<any[]>{return this.query("notifications",[["userId","==",u],["isRead","==",false],["isArchived","==",false]],{orderBy:"createdAt",direction:"desc"})} async getUnreadNotificationCount(u:number):Promise<number>{return this.count("notifications",[["userId","==",u],["isRead","==",false],["isArchived","==",false]])} async createNotification(x:any):Promise<any>{return this.insert("notifications",{isRead:false,isArchived:false,...x})} async markNotificationAsRead(id:number):Promise<any>{return this.update("notifications",id,{isRead:true})} async markNotificationAsUnread(id:number):Promise<any>{return this.update("notifications",id,{isRead:false})} async markAllNotificationsAsRead(u:number):Promise<void>{const changes=this.serialize({isRead:true,updatedAt:new Date()});await this.mutateInBatches("notifications",[["userId","==",u]],(batch,document)=>batch.set(document.ref,changes,{merge:true}))} async archiveNotification(id:number):Promise<any>{return this.update("notifications",id,{isArchived:true})} async deleteNotification(id:number):Promise<boolean>{return this.remove("notifications",id)} async deleteAllNotifications(u:number):Promise<void>{await this.mutateInBatches("notifications",[["userId","==",u]],(batch,document)=>batch.delete(document.ref))}
  async getBlogPostById(id:number):Promise<any>{return this.byId("blog_posts",id)} async getBlogPostBySlug(s:string):Promise<any>{return this.one("blog_posts",[["slug","==",s]])} async getAllBlogPosts():Promise<any[]>{return this.query("blog_posts",[],{orderBy:"createdAt",direction:"desc"})} async getPublishedBlogPosts():Promise<any[]>{return this.query("blog_posts",[["isPublished","==",true]],{orderBy:"createdAt",direction:"desc"})} async getBlogPostsByAuthor(a:number):Promise<any[]>{return this.query("blog_posts",[["authorId","==",a]],{orderBy:"createdAt",direction:"desc"})} async getBlogPostsByTag(t:string):Promise<any[]>{return this.query("blog_posts",[["tags","array-contains",t]],{orderBy:"createdAt",direction:"desc"})} async createBlogPost(x:any):Promise<any>{return this.insert("blog_posts",x,["slug"])} async updateBlogPost(id:number,x:any):Promise<any>{return this.update("blog_posts",id,x)} async deleteBlogPost(id:number):Promise<boolean>{return this.remove("blog_posts",id)} async incrementViewCount(id:number):Promise<void>{const r=await this.getBlogPostById(id);if(r)await this.update("blog_posts",id,{viewCount:(r.viewCount??0)+1})} async searchBlogPosts(q:string):Promise<any[]>{return this.tokenSearch("blog_posts",q,["title","excerpt","content"],50)}
  async createDiaryEntry(x:any):Promise<any>{return this.insert("diary_entries",x)} async updateDiaryEntry(id:number,x:any):Promise<any>{return this.update("diary_entries",id,x)} async deleteDiaryEntry(id:number,u?:number):Promise<boolean>{const r=await this.byId("diary_entries",id);return !!r&&(!u||r.userId===u)&&this.remove("diary_entries",id)} async getDiaryEntriesByUser(u:number):Promise<any[]>{return this.query("diary_entries",[["userId","==",u]],{orderBy:"consumedAt",direction:"desc"})} async getDiaryEntriesByUserAndDate(u:number,d:string):Promise<any[]>{const start=new Date(d),end=new Date(d);end.setDate(end.getDate()+1);return this.query("diary_entries",[["userId","==",u],["consumedAt",">=",start],["consumedAt","<",end]],{orderBy:"consumedAt"})} async getRecentDiaryEntries(u:number,l:number):Promise<any[]>{return this.query("diary_entries",[["userId","==",u]],{orderBy:"consumedAt",direction:"desc",limit:l})} async getDiaryEntries(u:number,d?:string,l?:number):Promise<any[]>{return d?this.getDiaryEntriesByUserAndDate(u,d):this.getRecentDiaryEntries(u,l??50)}
  async getDailyNutritionStats(userId:number,date:string):Promise<any>{
    const entries=await this.getDiaryEntriesByUserAndDate(userId,date);
    let calories=0,fat=0,carbs=0,proteins=0,salt=0,fiber=0;
    let totalProcessingScore=0,processingEntries=0;
    for(const entry of entries){
      const serving=entry.servingSize||1;
      calories+=(entry.calories||0)*serving;
      fat+=(entry.fat||0)*serving;
      carbs+=(entry.carbohydrates||0)*serving;
      proteins+=(entry.proteins||0)*serving;
      salt+=(entry.salt||0)*serving;
      fiber+=(entry.fiber||0)*serving;
      if(entry.processingScore!==null&&entry.processingScore!==undefined){
        totalProcessingScore+=entry.processingScore;
        processingEntries++;
      }
    }
    return{
      totalCalories:Math.round(calories*100)/100,
      totalFat:Math.round(fat*100)/100,
      totalCarbs:Math.round(carbs*100)/100,
      totalProteins:Math.round(proteins*100)/100,
      totalSalt:Math.round(salt*100)/100,
      totalFiber:Math.round(fiber*100)/100,
      entriesCount:entries.length,
      averageProcessingScore:processingEntries>0?Math.round((totalProcessingScore/processingEntries)*100)/100:0,
    };
  }
  async createDataChangeRequest(x:any):Promise<any>{return this.insert("data_change_requests",x)} async getDataChangeRequestsByUser(u:number):Promise<any[]>{return this.query("data_change_requests",[["userId","==",u]],{orderBy:"createdAt",direction:"desc"})} async getAllDataChangeRequests():Promise<any[]>{return this.query("data_change_requests",[],{orderBy:"createdAt",direction:"desc"})} async getDataChangeRequestsByStatus(s:string):Promise<any[]>{return this.query("data_change_requests",[["status","==",s]],{orderBy:"createdAt",direction:"desc"})} async getDataChangeRequestById(id:number):Promise<any>{return this.byId("data_change_requests",id)} async updateDataChangeRequest(id:number,x:any):Promise<any>{return this.update("data_change_requests",id,x)} async approveDataChangeRequest(id:number,b:number,c?:string):Promise<any>{return this.updateDataChangeRequest(id,{status:"approved",reviewedBy:b,reviewComments:c??null,reviewedAt:new Date()})} async rejectDataChangeRequest(id:number,b:number,c?:string):Promise<any>{return this.updateDataChangeRequest(id,{status:"rejected",reviewedBy:b,reviewComments:c??null,reviewedAt:new Date()})}
  async createUserGoals(x:any):Promise<any>{return this.insert("user_goals",x)} async updateUserGoals(u:number,x:any):Promise<any>{const r=await this.getUserGoals(u);return r&&this.update("user_goals",r.id,x)} async getUserGoals(u:number):Promise<any>{return this.one("user_goals",[["userId","==",u]])} async createUserProfile(x:any):Promise<any>{return this.insert("user_profiles",x)} async updateUserProfile(u:number,x:any):Promise<any>{const r=await this.getUserProfile(u);return r&&this.update("user_profiles",r.id,x)} async getUserProfile(u:number):Promise<any>{return this.one("user_profiles",[["userId","==",u]])}
  async createWeightEntry(x:any):Promise<any>{return this.insert("weight_entries",{...x,sourceCollection:"weight_entries"})} private weightRows(table:string,rows:any[]):any[]{return rows.map(row=>({...row,sourceCollection:table}))} private async resolveWeightCollection(id:number,userId?:number,sourceCollection?:string):Promise<string|undefined>{const collections=sourceCollection? [sourceCollection] : ["weight_entries","user_weight_entries"];if(collections.some(table=>table!=="weight_entries"&&table!=="user_weight_entries"))throw new Error("Invalid weight-entry sourceCollection.");const matches=(await Promise.all(collections.map(async table=>({table,row:await this.byId(table,id)})))).filter(match=>match.row&&(!userId||match.row.userId===userId));if(matches.length>1)throw new Error("Weight entry ID is ambiguous; include sourceCollection.");return matches[0]?.table} async getWeightEntriesByUser(u:number):Promise<any[]>{const rows=(await Promise.all(["weight_entries","user_weight_entries"].map(async table=>this.weightRows(table,await this.query(table,[["userId","==",u]],{orderBy:"recordedAt",direction:"desc"}))))).flat();return this.ordered(rows,"recordedAt",true)} async getRecentWeightEntries(u:number,l:number):Promise<any[]>{if(l<=0)return[];const rows=(await Promise.all(["weight_entries","user_weight_entries"].map(async table=>this.weightRows(table,await this.query(table,[["userId","==",u]],{orderBy:"recordedAt",direction:"desc",limit:l}))))).flat();return this.ordered(rows,"recordedAt",true,l)} async getLatestWeightEntry(u:number):Promise<any>{return (await this.getRecentWeightEntries(u,1))[0]} async updateWeightEntry(id:number,x:any,sourceCollection?:string):Promise<any>{const collection=await this.resolveWeightCollection(id,undefined,sourceCollection);if(!collection)return undefined;const{sourceCollection:_ignored,...changes}=x;const updated=await this.update(collection,id,{...changes,sourceCollection:collection});return updated&&{...updated,sourceCollection:collection}} async deleteWeightEntry(id:number,u:number,sourceCollection?:string):Promise<boolean>{const collection=await this.resolveWeightCollection(id,u,sourceCollection);return !!collection&&this.remove(collection,id)} async updateUserCurrentWeight(u:number,w:number):Promise<boolean>{return !!await this.updateUserProfile(u,{currentWeight:w})} async getDailyNutritionProgress(u:number,d:string):Promise<any>{const a=await this.getDiaryEntriesByUserAndDate(u,d),sum=(k:string)=>a.reduce((n,r)=>n+Number(r[k]??r.nutriments?.[k]??0),0);return{calories:sum("calories"),fat:sum("fat"),carbs:sum("carbs"),proteins:sum("proteins"),salt:sum("salt"),fiber:sum("fiber"),averageProcessingScore:a.length?sum("processingScore")/a.length:0,entriesCount:a.length}}
  async getAllProductDatabases():Promise<any[]>{return this.query("product_databases",[],{orderBy:"priority"})} async getProductDatabaseById(id:number):Promise<any>{return this.byId("product_databases",id)} async getProductDatabaseByName(n:string):Promise<any>{return this.one("product_databases",[["databaseName","==",n]])} async createProductDatabase(x:any):Promise<any>{return this.insert("product_databases",x,["databaseName","priority"])} async updateProductDatabase(id:number,x:any):Promise<any>{return this.update("product_databases",id,x)} async deleteProductDatabase(id:number):Promise<boolean>{return this.remove("product_databases",id)} async reorderProductDatabases(x:any[]):Promise<any[]>{await Promise.all(x.map(r=>this.update("product_databases",r.id,{priority:r.priority})));return this.getAllProductDatabases()} async testProductDatabase(id:number,barcode:string):Promise<any>{const database=await this.getProductDatabaseById(id);if(!database)throw new Error("Product database not found");return{database,barcode,success:false,message:"Firestore storage does not perform external API calls"}} async testAllProductDatabases(barcode:string):Promise<any[]>{return Promise.all((await this.getAllProductDatabases()).map(x=>this.testProductDatabase(x.id,barcode)))} async initializeDefaultProductDatabases():Promise<any[]>{return this.getAllProductDatabases()}
  async logDeviceIdentifier(x:any):Promise<any>{const old=await this.getDeviceIdentifierByHash(x.identifierHash);return old?this.update("device_identifiers",old.id,{...x,lastSeen:new Date(),visitCount:(old.visitCount??0)+1}):this.insert("device_identifiers",{...x,firstSeen:new Date(),lastSeen:new Date(),visitCount:1,isActive:true},["identifierHash"])} async getDeviceIdentifierByHash(h:string):Promise<any>{return this.one("device_identifiers",[["identifierHash","==",h]])} async updateDeviceLastSeen(h:string):Promise<void>{const x=await this.getDeviceIdentifierByHash(h);if(x)await this.update("device_identifiers",x.id,{lastSeen:new Date(),visitCount:(x.visitCount??0)+1})} async getDeviceAnalytics():Promise<any>{const [totalDevices,activeDevices]=await Promise.all([this.count("device_identifiers"),this.count("device_identifiers",[["isActive","==",true]])]);const x=await this.query("device_identifiers",[],{orderBy:"lastSeen",direction:"desc"});return{totalDevices,activeDevices,platforms:x.reduce((a,r)=>({...a,[r.platform??"unknown"]:(a[r.platform??"unknown"]??0)+1}),{})}}
  async getCameraSettings():Promise<any>{return this.singleton("camera_settings")} async updateCameraSettings(x:any):Promise<any>{return this.singleton("camera_settings",x)} async resetCameraSettingsToDefaults():Promise<any>{const r=await this.getCameraSettings();return this.update("camera_settings",r.id,{})} async getUserCameraSettings(u:number):Promise<any>{return (await this.one("user_camera_settings",[["userId","==",u]]))??this.createUserCameraSettings(u)} async createUserCameraSettings(u:number,x:any={}):Promise<any>{return this.insert("user_camera_settings",{userId:u,...x})} async updateUserCameraSettings(u:number,x:any):Promise<any>{const r=await this.getUserCameraSettings(u);return this.update("user_camera_settings",r.id,x)} async resetUserCameraSettingsToDefaults(u:number):Promise<any>{const r=await this.getUserCameraSettings(u);return this.update("user_camera_settings",r.id,{})}
  async getAllMenuItems():Promise<any[]>{return this.query("menu_items",[],{orderBy:"order"})} async getMenuItemById(id:number):Promise<any>{return this.byId("menu_items",id)} async createMenuItem(x:any):Promise<any>{return this.insert("menu_items",x)} async updateMenuItem(id:number,x:any):Promise<any>{return this.update("menu_items",id,x)} async deleteMenuItem(id:number):Promise<void>{await this.remove("menu_items",id)} async reorderMenuItems(x:any[]):Promise<any[]>{await Promise.all(x.map(r=>this.update("menu_items",r.id,{order:r.order})));return this.getAllMenuItems()} async getWebsiteSettings():Promise<any>{return this.singleton("website_settings")} async updateWebsiteSettings(x:any):Promise<any>{return this.singleton("website_settings",x)} async getSpeechSettings():Promise<any>{return this.singleton("speech_settings")} async updateSpeechSettings(x:any):Promise<any>{return this.singleton("speech_settings",x)} async resetSpeechSettingsToDefaults():Promise<any>{const r=await this.getSpeechSettings();return this.update("speech_settings",r.id,{})}
  async getUserOnboarding(u:number):Promise<any>{return this.one("user_onboarding",[["userId","==",u]])} async createUserOnboarding(x:any):Promise<any>{return this.insert("user_onboarding",x)} async updateUserOnboarding(u:number,x:any):Promise<any>{const r=await this.getUserOnboarding(u);return r&&this.update("user_onboarding",r.id,x)} async markOnboardingComplete(u:number):Promise<boolean>{return !!await this.updateUser(u,{onboardingCompleted:true})} async getRewardingSystemSettings():Promise<any>{return this.singleton("rewarding_system_settings")} async updateRewardingSystemSettings(x:any):Promise<any>{return this.singleton("rewarding_system_settings",x)} async initializeDefaultRewardingSystemSettings():Promise<any>{return this.getRewardingSystemSettings()}
  async getAllReleases():Promise<any[]>{return this.query("releases",[],{orderBy:"createdAt",direction:"desc"})}
  async getPublishedReleases():Promise<any[]>{return this.query("releases",[["status","==","published"],["isPublic","==",true]],{orderBy:"releaseDateSort",direction:"desc"})}
  async getFeaturedReleases():Promise<any[]>{return this.query("releases",[["status","==","published"],["isPublic","==",true],["isFeatured","==",true]],{orderBy:"releaseDateSort",direction:"desc",limit:5})}
  async getReleaseById(id:number):Promise<any>{return this.byId("releases",id)}
  async getReleaseByVersion(v:string):Promise<any>{return this.one("releases",[["version","==",v]])}
  async getRecentReleases(l:number):Promise<any[]>{return this.query("releases",[["status","==","published"],["isPublic","==",true]],{orderBy:"releaseDateSort",direction:"desc",limit:l})}
  async createRelease(x:any):Promise<any>{
    const supplied=Object.fromEntries(Object.entries(x).filter(([,value])=>value!==undefined));
    return this.insert("releases",{type:"feature",priority:"normal",status:"draft",isPublic:true,isFeatured:false,notificationSent:false,...supplied},["version"]);
  }
  async updateRelease(id:number,x:any):Promise<any>{return this.update("releases",id,x)}
  async deleteRelease(id:number):Promise<boolean>{return this.remove("releases",id)}
  async publishRelease(id:number,u:number):Promise<any>{return this.update("releases",id,{status:"published",publishedBy:u,publishedAt:new Date()})}
  async unpublishRelease(id:number):Promise<any>{return this.update("releases",id,{status:"draft"})}
  async archiveRelease(id:number):Promise<any>{return this.update("releases",id,{status:"archived"})}
  async getReleasesByType(x:string):Promise<any[]>{return this.query("releases",[["type","==",x],["status","==","published"],["isPublic","==",true]],{orderBy:"releaseDateSort",direction:"desc"})}
  async getReleasesByPriority(x:string):Promise<any[]>{return this.query("releases",[["priority","==",x],["status","==","published"],["isPublic","==",true]],{orderBy:"releaseDateSort",direction:"desc"})}
  async markReleaseNotificationSent(id:number):Promise<any>{return this.update("releases",id,{notificationSent:true,notificationSentAt:new Date()})}
  async createCalendarEntry(x:any):Promise<any>{return this.insert("calendar_entries",x)} async getCalendarEntriesByUser(u:number):Promise<any[]>{return this.query("calendar_entries",[["userId","==",u]],{orderBy:"startDate",direction:"desc"})} async getCalendarEntries(u:number):Promise<any[]>{return this.getCalendarEntriesByUser(u)} async getCalendarEntriesByUserAndDateRange(u:number,a:string,b:string):Promise<any[]>{const rows=await this.query("calendar_entries",[["userId","==",u],["startDate","<=",b]],{orderBy:"startDate"});return rows.filter(r=>!r.endDate||r.endDate>=a)} async getCalendarEntryById(id:number):Promise<any>{return this.byId("calendar_entries",id)} async updateCalendarEntry(id:number,x:any):Promise<any>{return this.update("calendar_entries",id,x)} async deleteCalendarEntry(id:number,u?:number):Promise<boolean>{const r=await this.byId("calendar_entries",id);return !!r&&(!u||r.userId===u)&&this.remove("calendar_entries",id)} async getActiveCalendarEntries(u:number):Promise<any[]>{return this.query("calendar_entries",[["userId","==",u],["status","==","active"]],{orderBy:"startDate"})}
  async createScheduleGenHistory(data:any):Promise<any>{
    const supplied=Object.fromEntries(Object.entries(data).filter(([,value])=>value!==undefined));
    return this.insert("schedule_gen_history",{
      aiModel:"gpt-4o",
      calendarEntryId:null,
      generationTimeMs:null,
      tokensUsed:null,
      status:"success",
      errorMessage:null,
      ...supplied,
    });
  }
  async getOrCreateAiConfiguration():Promise<any>{
    const existing=(await this.query("ai_configuration",[],{orderBy:"id",limit:1}))[0];
    if(existing)return existing;
    return this.insert("ai_configuration",{
      analysisAiModel:"gpt-4o",
      analysisAiTemperature:0.3,
      analysisAiMaxTokens:1500,
      analysisAiSystemPrompt:"You are a professional nutritionist and food analysis expert. Analyze food products and ingredients to provide accurate processing scores, nutritional insights, and health recommendations.",
      analysisAiEnabled:true,
      updatedBy:null,
    });
  }
  async updateAiConfiguration(updates:any,updatedBy?:number):Promise<any>{
    const existing=await this.getOrCreateAiConfiguration();
    return this.update("ai_configuration",existing.id,{...updates,updatedBy,updatedAt:new Date()});
  }
  async getUserMealTimes(u:number):Promise<any>{return this.one("user_meal_times",[["userId","==",u]])} async createUserMealTimes(x:any):Promise<any>{return this.insert("user_meal_times",x)} async updateUserMealTimes(u:number,x:any):Promise<any>{const r=await this.getUserMealTimes(u);return r&&this.update("user_meal_times",r.id,x)}
  async createPromptHistory(x:any):Promise<any>{return this.insert("prompt_history",x)} async getPromptHistoryByUser(u:number,l=50):Promise<any[]>{return this.query("prompt_history",[["userId","==",u]],{orderBy:"createdAt",direction:"desc",limit:l})} async getPromptHistoryByFeature(f:string,l=50):Promise<any[]>{return this.query("prompt_history",[["feature","==",f]],{orderBy:"createdAt",direction:"desc",limit:l})} async getPromptHistoryStats():Promise<any>{const a=await this.query("prompt_history",[],{orderBy:"createdAt",direction:"desc"}),totalPrompts=await this.count("prompt_history"),count=(k:string)=>a.reduce((o,r)=>({...o,[r[k]??"unknown"]:(o[r[k]??"unknown"]??0)+1}),{});return{totalPrompts,totalTokensUsed:a.reduce((n,r)=>n+(r.tokensUsed??0),0),avgResponseTime:a.length?a.reduce((n,r)=>n+(r.responseTimeMs||0),0)/a.length:0,modelUsage:count("model"),featureUsage:count("feature")}}
  async createRecipeSearchHistory(x:any):Promise<any>{return this.insert("recipe_search_history",x)} async getRecipeSearchHistoryByUser(u:number,l=50):Promise<any[]>{return this.query("recipe_search_history",[["userId","==",u]],{orderBy:"createdAt",direction:"desc",limit:l})} async getRecipeSearchHistoryById(id:number):Promise<any>{return this.byId("recipe_search_history",id)} async deleteRecipeSearchHistory(id:number,u?:number):Promise<boolean>{const r=await this.byId("recipe_search_history",id);return !!r&&(!u||r.userId===u)&&this.remove("recipe_search_history",id)} async getRecentRecipeSearchHistory(u:number,l:number):Promise<any[]>{return this.getRecipeSearchHistoryByUser(u,l)}
  async saveRecipeToDatabase(recipeData: any): Promise<any> {
    const recipes = this.col("recipes");
    const counter = this.ref("system_counters", "recipes");
    return this.db.runTransaction(async (tx: any) => {
      const matches = await tx.get(
        recipes.where("recipeId", "==", recipeData.recipeId).where("source", "==", recipeData.source),
      );
      if (!matches.empty) {
        const ref = matches.docs[0].ref;
        const previous = this.row(matches.docs[0])!;
        const changes = this.serialize({
          searchCount: Number(previous.searchCount ?? 0) + 1,
          lastSearched: new Date(),
          updatedAt: new Date(),
        });
        tx.set(ref, changes, { merge: true });
        return this.deserialize({ ...previous, ...changes });
      }
      const current = this.row(await tx.get(counter))?.value ?? 0;
      const id = Number(current) + 1;
      const record = this.serialize({
        ...recipeData,
        id,
        searchCount: recipeData.searchCount ?? 1,
        lastSearched: recipeData.lastSearched ?? new Date(),
        createdAt: recipeData.createdAt ?? new Date(),
        updatedAt: new Date(),
      });
      tx.set(counter, { value: id }, { merge: true });
      tx.create(this.ref("recipes", id), record);
      return this.deserialize(record);
    });
  }
  async saveRecipe(x:any):Promise<any>{const found=await this.getSavedRecipeByUserAndRecipeId(x.userId,x.recipeId);return found??this.insert("saved_recipes",x)} async getSavedRecipesByUser(u:number):Promise<any[]>{return this.query("saved_recipes",[["userId","==",u]],{orderBy:"createdAt",direction:"desc"})} async getSavedRecipeById(id:number,u:number):Promise<any>{const r=await this.byId("saved_recipes",id);return r?.userId===u?r:undefined} async updateSavedRecipe(id:number,u:number,x:any):Promise<any>{const r=await this.getSavedRecipeById(id,u);return r&&this.update("saved_recipes",id,x)} async deleteSavedRecipe(id:number,u:number):Promise<boolean>{const r=await this.getSavedRecipeById(id,u);return !!r&&this.remove("saved_recipes",id)} async isRecipeSaved(u:number,id:string):Promise<boolean>{return !!await this.getSavedRecipeByUserAndRecipeId(u,id)} async getSavedRecipeByUserAndRecipeId(u:number,id:string):Promise<any>{return this.one("saved_recipes",[["userId","==",u],["recipeId","==",id]])}
}