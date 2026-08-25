import { InsertProduct } from "@shared/schema";
import { fetchProductFromAgrifoodData } from "./agri-food-data";
import { fetchProductFromOpenFoodFacts } from "./openfoodfacts";
import { fetchProductFromUSDA } from "./usda";
import { fetchProductFromEdamam } from "./edamam";
import { fetchProductFromUPCDatabase } from "./upc";
import { fetchProductFromEFSA } from "./efsa";
import { fetchProductFromHealthCanada } from "./health-canada";
import { fetchProductFromAustralianFood } from "./australia-food";
import { fetchProductFromBarcodeSpider } from "./barcode-spider";
import { fetchProductFromEANSearch } from "./ean-search";
import { fetchProductFromProductAPI } from "./product-api";
import { fetchProductFromRIVM } from "./rivm";
import { fetchProductFromNEVO } from "./nevo";
import { fetchProductFromVoedingscentrum } from "./voedingscentrum";
import { fetchProductFromFoodDataCentral } from "./fooddata-central";
import { fetchProductFromKenniscentrum } from "./kenniscentrum";
import { fetchProductFromFoodDBCA } from "./fooddb-ca";
import { fetchProductFromUSDAFDC } from "./usda-fdc";
import { fetchProductFromOpenNutrition } from "./opennutrition";
import { fetchProductFromNutritionix } from "./nutritionix";
import { fetchProductFromSpoonacular } from "./spoonacular";
import { fetchProductFromAPINinjas } from "./api-ninjas";
import { fetchProductFromLeda } from "./leda";
import { analyzeIngredients, analyzeGlycemicIndex, analyzeProductionProcess, getUserAIProvider, generateMissingIngredients } from "./openai";
import { isBarcode, searchProductByText } from "./text-search";
import { storage } from "../runtime-storage";
import { InsertFoodDatabaseApiHistory } from "@shared/schema";
import { v4 as uuidv4 } from 'uuid';

interface ProductLookupResult {
  product: InsertProduct | null;
  source: string;
  error?: string;
}

/**
 * Calculate data quality score for a product (0-100)
 */
function calculateDataQualityScore(product: InsertProduct | null): number {
  if (!product) return 0;
  
  let score = 0;
  
  // Product name (20 points)
  if (product.productName && product.productName.trim().length > 0) {
    score += 20;
  }
  
  // Brands (15 points)
  if (product.brands && product.brands.trim().length > 0) {
    score += 15;
  }
  
  // Ingredients (25 points)
  if (product.ingredientsText && product.ingredientsText.trim().length > 5) {
    score += 25;
  }
  
  // Nutrition data (25 points)
  if (product.nutriments && Object.keys(product.nutriments).length > 0) {
    score += 25;
  }
  
  // Image (15 points)
  if (product.imageUrl && product.imageUrl.trim().length > 0) {
    score += 15;
  }
  
  return Math.min(score, 100);
}

/**
 * Save API call history to database
 */
async function saveApiCallHistory(
  searchSessionId: string,
  barcode: string,
  apiName: string,
  apiOrder: number,
  startTime: number,
  success: boolean,
  product: InsertProduct | null,
  error?: string,
  userId?: number,
  httpStatusCode?: number,
  aiGenerated: boolean = false
): Promise<void> {
  try {
    const endTime = Date.now();
    const responseTimeMs = endTime - startTime;
    const dataQualityScore = calculateDataQualityScore(product);
    
    const apiHistory: InsertFoodDatabaseApiHistory = {
      searchSessionId,
      barcode,
      userId: userId || null,
      apiName,
      apiEndpoint: null, // Could be populated with actual API endpoint if needed
      apiOrder,
      success,
      dataFound: !!product,
      responseTimeMs,
      httpStatusCode: httpStatusCode || null,
      errorMessage: error || null,
      hasProductName: !!(product?.productName),
      hasBrands: !!(product?.brands),
      hasIngredients: !!(product?.ingredientsText),
      hasNutrition: !!(product?.nutriments && Object.keys(product.nutriments).length > 0),
      hasImage: !!(product?.imageUrl),
      dataQualityScore,
      aiIngredientsGenerated: aiGenerated,
      finalResultUsed: false, // Will be updated later
      cascadeStoppedHere: false, // Will be updated later
    };
    
    await storage.saveFoodDatabaseApiHistory(apiHistory);
    console.log(`API history saved: ${apiName} - Success: ${success}, Data Found: ${!!product}, Quality Score: ${dataQualityScore}`);
  } catch (error) {
    console.error('Failed to save API history:', error);
  }
}

/**
 * Helper function to attempt AI ingredient generation for products missing ingredients
 */
async function attemptAIIngredientGeneration(
  product: InsertProduct, 
  userAIProvider: string, 
  userId?: number
): Promise<boolean> {
  if (!product.productName || product.ingredientsText) {
    return false; // No product name or already has ingredients
  }

  console.log('Attempting AI ingredient generation for missing ingredients...');
  try {
    const aiIngredients = await generateMissingIngredients(
      product.productName,
      product.brands,
      'en',
      userAIProvider,
      userId
    );
    
    if (aiIngredients.ingredients && aiIngredients.ingredients !== "Unable to generate ingredients at this time") {
      product.ingredientsText = `[AI-Generated] ${aiIngredients.ingredients}`;
      product.processingExplanation = `AI-generated ingredients (${aiIngredients.confidence} confidence): ${aiIngredients.explanation}`;
      console.log(`Successfully generated AI ingredients with ${aiIngredients.confidence} confidence`);
      return true;
    }
  } catch (error) {
    console.error("Failed to generate AI ingredients:", error);
  }
  
  return false;
}

/**
 * Evaluates if product data is sufficient for user needs
 * Returns true if product has meaningful data, false if insufficient
 */
function isProductDataSufficient(product: InsertProduct): boolean {
  // Basic requirement: must have a product name or barcode
  if (!product.productName && !product.barcode) {
    console.log('Product rejected: No name or barcode');
    return false;
  }

  // Must have at least one of these data points to be considered sufficient:
  // 1. Ingredients text (for processing analysis) - reduced from 10 to 5 characters
  // 2. Nutriments data (for nutrition analysis) 
  // 3. Both product name and brands (for identification)
  // 4. Just product name (for basic identification)
  const hasIngredients = product.ingredientsText && product.ingredientsText.trim().length > 5;
  const hasNutriments = product.nutriments && Object.keys(product.nutriments).length > 0;
  const hasBasicInfo = Boolean(product.productName && product.brands && typeof product.brands === 'string' && product.brands.trim().length > 0);
  const hasProductName = Boolean(product.productName && product.productName.trim().length > 0);
  
  const sufficientDataFound = hasIngredients || hasNutriments || hasBasicInfo || hasProductName;
  
  if (!sufficientDataFound) {
    console.log('Product rejected: Insufficient data - missing ingredients, nutrients, basic info, and product name');
    console.log(`- Has ingredients (>5 chars): ${hasIngredients}`);
    console.log(`- Has nutriments: ${hasNutriments}`);
    console.log(`- Has basic info (name + brands): ${hasBasicInfo}`);
    console.log(`- Has product name: ${hasProductName}`);
  }

  return sufficientDataFound;
}

export async function smartProductLookup(input: string, filters?: { includeBrands?: string[], excludeBrands?: string[] }, userId?: number): Promise<ProductLookupResult> {
  console.log(`Starting smart lookup for input: ${input}`);

  // Check if input is a barcode or text
  if (isBarcode(input)) {
    console.log('Input detected as barcode, using cascading fallback system');
    return cascadingProductLookup(input, userId);
  } else {
    console.log('Input detected as text, using text search');
    return searchProductByText(input, filters, userId);
  }
}

export async function cascadingProductLookup(barcode: string, userId?: number): Promise<ProductLookupResult> {
  console.log(`Starting cascading lookup for barcode: ${barcode}`);

  // Generate unique search session ID for tracking
  const searchSessionId = uuidv4();
  console.log(`Search session ID: ${searchSessionId}`);

  // Track product names found during cascade for potential text search fallback
  const foundProductNames: string[] = [];

  // Get user's AI provider setting
  const userAIProvider = await getUserAIProvider(userId);

  // 1. Edamam Food Database (Primary)
  let apiOrder = 1;
  try {
    console.log('1. Trying Edamam Food Database (Primary)...');
    const startTime = Date.now();
    const edamamProduct = await fetchProductFromEdamam(barcode);
    
    // Save API call history
    await saveApiCallHistory(searchSessionId, barcode, 'Edamam', apiOrder, startTime, true, edamamProduct, undefined, userId);
    
    if (edamamProduct) {
      // Track product name if found
      if (edamamProduct.productName && !foundProductNames.includes(edamamProduct.productName)) {
        foundProductNames.push(edamamProduct.productName);
        console.log(`Collected product name from Edamam: ${edamamProduct.productName}`);
      }

      // Try AI ingredient generation if we have product name but no ingredients
      if (!edamamProduct.ingredientsText && edamamProduct.productName) {
        console.log('Edamam product missing ingredients, attempting AI generation...');
        const aiGenerated = await attemptAIIngredientGeneration(edamamProduct, userAIProvider, userId);
        if (aiGenerated) {
          // Update API history to show AI ingredients were generated
          await saveApiCallHistory(searchSessionId, barcode, 'Edamam-AI', apiOrder + 0.1, Date.now(), true, edamamProduct, undefined, userId, undefined, true);
          console.log('Successfully enhanced Edamam product with AI-generated ingredients');
        }
      }

      // Check if product data is sufficient (after potential AI enhancement)
      if (!isProductDataSufficient(edamamProduct)) {
        console.log('Edamam product has insufficient data, continuing cascade...');
      } else {
        // Analyze ingredients if available (including AI-generated)
        if (edamamProduct.ingredientsText) {
          try {
            const analysis = await analyzeIngredients(
              edamamProduct.ingredientsText,
              edamamProduct.productName || "Unknown Product",
              'en',
              userAIProvider,
              userId
            );
            edamamProduct.processingScore = analysis.score;
            edamamProduct.processingExplanation = analysis.explanation;
          } catch (error) {
            console.error("Failed to analyze Edamam ingredients:", error);
            edamamProduct.processingExplanation = "Unable to analyze ingredients at this time";
          }

          // Analyze production process (including AI-generated ingredients)
          try {
            const productionProcess = await analyzeProductionProcess(
              edamamProduct.ingredientsText,
              edamamProduct.productName || "Unknown Product",
              edamamProduct.nutriments || {},
              'en',
              userAIProvider,
              userId
            );
            edamamProduct.productionProcess = productionProcess;
          } catch (error) {
            console.error("Failed to analyze Edamam production process:", error);
            edamamProduct.productionProcess = "Unable to analyze production process at this time";
          }
        }

        // Analyze glycemic index if we have nutrition data
        if (edamamProduct.nutriments) {
          try {
            const glycemicAnalysis = await analyzeGlycemicIndex(
              edamamProduct.ingredientsText || "",
              edamamProduct.productName || "Unknown Product",
              edamamProduct.nutriments,
              'en',
              userAIProvider,
              userId
            );
            edamamProduct.glycemicIndex = glycemicAnalysis.glycemicIndex;
            edamamProduct.glycemicLoad = glycemicAnalysis.glycemicLoad;
            edamamProduct.glycemicExplanation = glycemicAnalysis.explanation;
          } catch (error) {
            console.error("Failed to analyze Edamam glycemic index:", error);
            edamamProduct.glycemicExplanation = "Unable to analyze glycemic impact at this time";
          }
        }

        console.log('Found sufficient product data in Edamam Food Database');
        return { product: edamamProduct, source: 'Edamam' };
      }
    }
  } catch (error) {
    console.error('Edamam lookup failed:', error);
    // Save failed API call history
    await saveApiCallHistory(searchSessionId, barcode, 'Edamam', apiOrder, Date.now(), false, null, (error as Error).message, userId);
  }

  // 2. OpenFoodFacts (Secondary)
  apiOrder++;
  try {
    console.log('2. Trying OpenFoodFacts (Secondary)...');
    const startTime = Date.now();
    const openFoodFactsData = await fetchProductFromOpenFoodFacts(barcode);
    
    if (openFoodFactsData && openFoodFactsData.status === 1) {
      const product = openFoodFactsData.product;
      
      // Create product data structure first
      // Process nutriments to ensure proper calories mapping
      let processedNutriments = null;
      if (product.nutriments) {
        processedNutriments = { ...product.nutriments };
        
        // OpenFoodFacts typically provides energy_100g in kJ, convert to kcal for consistency
        if (processedNutriments.energy_100g && !processedNutriments.energy_kcal_100g) {
          processedNutriments.energy_kcal_100g = processedNutriments.energy_100g / 4.184;
        }
      }
      
      const productData: InsertProduct = {
        barcode,
        productName: product.product_name || null,
        brands: product.brands || null,
        imageUrl: product.image_url || null,
        ingredientsText: product.ingredients_text || null,
        nutriments: processedNutriments,
        processingScore: 0,
        processingExplanation: product.ingredients_text ? "Analysis pending" : "No ingredients available for analysis",
        glycemicIndex: null,
        glycemicLoad: null,
        glycemicExplanation: "No data available for glycemic analysis",
        productionProcess: "No production process analysis available",
        dataSource: 'OpenFoodFacts'
      };

      // Track product name if found
      if (productData.productName && !foundProductNames.includes(productData.productName)) {
        foundProductNames.push(productData.productName);
        console.log(`Collected product name from OpenFoodFacts: ${productData.productName}`);
      }

      // Save API call history
      await saveApiCallHistory(searchSessionId, barcode, 'OpenFoodFacts', apiOrder, startTime, true, productData, undefined, userId);

      // Debug: Log complete product data quality 
      console.log('OpenFoodFacts Data Quality Check:');
      console.log(`- Product Name: ${productData.productName || 'MISSING'}`);
      console.log(`- Brands: ${productData.brands || 'MISSING'}`);
      console.log(`- Ingredients: ${productData.ingredientsText ? `${productData.ingredientsText.length} chars` : 'MISSING'}`);
      console.log(`- Nutrients: ${productData.nutriments && Object.keys(productData.nutriments).length > 0 ? Object.keys(productData.nutriments).length + ' nutrients' : 'MISSING'}`);
      console.log(`- Image: ${productData.imageUrl ? 'YES' : 'MISSING'}`);

      // Try AI ingredient generation if we have product name but no ingredients
      if (!productData.ingredientsText && productData.productName) {
        console.log('OpenFoodFacts product missing ingredients, attempting AI generation...');
        const aiGenerated = await attemptAIIngredientGeneration(productData, userAIProvider, userId);
        if (aiGenerated) {
          // Update API history to show AI ingredients were generated
          await saveApiCallHistory(searchSessionId, barcode, 'OpenFoodFacts-AI', apiOrder + 0.1, Date.now(), true, productData, undefined, userId, undefined, true);
          console.log('Successfully enhanced OpenFoodFacts product with AI-generated ingredients');
        }
      }

      // Check if product data is sufficient (after potential AI enhancement)
      if (!isProductDataSufficient(productData)) {
        console.log('OpenFoodFacts product has insufficient data, continuing cascade...');
      } else {
        // Debug: Log what ingredients we have (including AI-generated)
        console.log(`OpenFoodFacts ingredients found: ${productData.ingredientsText ? 'YES' : 'NO'}`);
        if (productData.ingredientsText) {
          console.log(`Ingredients length: ${productData.ingredientsText.length} characters`);
          console.log(`Ingredients type: ${productData.ingredientsText.startsWith('[AI-Generated]') ? 'AI-Generated' : 'Original'}`);
        }
        
        // Analyze ingredients if available (including AI-generated)
        if (productData.ingredientsText) {
          try {
            const analysis = await analyzeIngredients(
              productData.ingredientsText,
              productData.productName || "Unknown Product",
              'en',
              userAIProvider,
              userId
            );
            productData.processingScore = analysis.score;
            productData.processingExplanation = analysis.explanation;
          } catch (error) {
            console.error("Failed to analyze ingredients:", error);
            productData.processingExplanation = "Unable to analyze ingredients at this time";
          }
        }

        // Analyze glycemic index if we have nutrition data (ingredients not required)
        if (product.nutriments) {
          try {
            const glycemicAnalysis = await analyzeGlycemicIndex(
              productData.ingredientsText || "",
              productData.productName || "Unknown Product",
              productData.nutriments,
              'en',
              userAIProvider,
              userId
            );
            productData.glycemicIndex = glycemicAnalysis.glycemicIndex;
            productData.glycemicLoad = glycemicAnalysis.glycemicLoad;
            productData.glycemicExplanation = glycemicAnalysis.explanation;
          } catch (error) {
            console.error("Failed to analyze glycemic index:", error);
            productData.glycemicExplanation = "Unable to analyze glycemic impact at this time";
          }
        }

        // Analyze production process (including AI-generated ingredients)
        if (productData.ingredientsText) {
          try {
            productData.productionProcess = await analyzeProductionProcess(
              productData.ingredientsText,
              productData.productName || "Unknown Product",
              productData.nutriments || {},
              'en',
              userAIProvider,
              userId
            );
          } catch (error) {
            console.error("Failed to analyze production process:", error);
            productData.productionProcess = "Unable to analyze production process at this time";
          }
        }

        console.log('Found sufficient product data in OpenFoodFacts');
        return { product: productData, source: 'OpenFoodFacts' };
      }
    } else {
      // No product found 
      await saveApiCallHistory(searchSessionId, barcode, 'OpenFoodFacts', apiOrder, startTime, true, null, 'No product found', userId);
    }
  } catch (error) {
    console.error('OpenFoodFacts lookup failed:', error);
    // Save failed API call history
    await saveApiCallHistory(searchSessionId, barcode, 'OpenFoodFacts', apiOrder, Date.now(), false, null, (error as Error).message, userId);
  }

  // 3. Agri-food Data (Tertiary)
  try {
    console.log('3. Trying Agri-food Data (Tertiary)...');
    const agrifoodProduct = await fetchProductFromAgrifoodData(barcode);
    
    if (agrifoodProduct) {
      // Track product name if found
      if (agrifoodProduct.productName && !foundProductNames.includes(agrifoodProduct.productName)) {
        foundProductNames.push(agrifoodProduct.productName);
        console.log(`Collected product name from Agri-food Data: ${agrifoodProduct.productName}`);
      }

      // Check if product data is sufficient
      if (!isProductDataSufficient(agrifoodProduct)) {
        console.log('Agri-food Data product has insufficient data, continuing cascade...');
        
        // Try AI ingredient generation if we have product name but no ingredients
        const aiGenerated = await attemptAIIngredientGeneration(agrifoodProduct, userAIProvider, userId);
        if (aiGenerated) {
          console.log('Enhanced Agri-food Data product with AI-generated ingredients');
        }
      }
      
      // Process if data is sufficient (including after AI generation)
      if (isProductDataSufficient(agrifoodProduct)) {
        // Analyze ingredients if available
        if (agrifoodProduct.ingredientsText) {
          try {
            const analysis = await analyzeIngredients(
              agrifoodProduct.ingredientsText,
              agrifoodProduct.productName || "Unknown Product",
              'en',
              userAIProvider,
              userId
            );
            agrifoodProduct.processingScore = analysis.score;
            agrifoodProduct.processingExplanation = analysis.explanation;
          } catch (error) {
            console.error("Failed to analyze Agri-food Data ingredients:", error);
            agrifoodProduct.processingExplanation = "Unable to analyze ingredients at this time";
          }

          // Analyze production process
          try {
            const productionProcess = await analyzeProductionProcess(
              agrifoodProduct.ingredientsText,
              agrifoodProduct.productName || "Unknown Product",
              agrifoodProduct.nutriments || {},
              'en',
              userAIProvider,
              userId
            );
            agrifoodProduct.productionProcess = productionProcess;
          } catch (error) {
            console.error("Failed to analyze Agri-food Data production process:", error);
            agrifoodProduct.productionProcess = "Unable to analyze production process at this time";
          }
        }

        // Analyze glycemic index if we have nutrition data
        if (agrifoodProduct.nutriments) {
          try {
            const glycemicAnalysis = await analyzeGlycemicIndex(
              agrifoodProduct.ingredientsText || "",
              agrifoodProduct.productName || "Unknown Product",
              agrifoodProduct.nutriments,
              'en',
              userAIProvider,
              userId
            );
            agrifoodProduct.glycemicIndex = glycemicAnalysis.glycemicIndex;
            agrifoodProduct.glycemicLoad = glycemicAnalysis.glycemicLoad;
            agrifoodProduct.glycemicExplanation = glycemicAnalysis.explanation;
          } catch (error) {
            console.error("Failed to analyze Agri-food Data glycemic index:", error);
            agrifoodProduct.glycemicExplanation = "Unable to analyze glycemic impact at this time";
          }
        }

        console.log('Found sufficient product data in Agri-food Data');
        return { product: agrifoodProduct, source: 'Agri-food Data' };
      }
    }
  } catch (error) {
    console.error('Agri-food Data lookup failed:', error);
  }

  // 4. Spoonacular (Quaternary)
  try {
    console.log('4. Trying Spoonacular (Quaternary)...');
    const spoonacularProduct = await fetchProductFromSpoonacular(barcode);
    
    if (spoonacularProduct) {
      // Check if product data is sufficient
      if (!isProductDataSufficient(spoonacularProduct)) {
        console.log('Spoonacular product has insufficient data, continuing cascade...');
        
        // Try AI ingredient generation if we have product name but no ingredients
        const aiGenerated = await attemptAIIngredientGeneration(spoonacularProduct, userAIProvider, userId);
        if (aiGenerated) {
          console.log('Enhanced Spoonacular product with AI-generated ingredients');
        }
      }
      
      // Process if data is sufficient (including after AI generation)
      if (isProductDataSufficient(spoonacularProduct)) {
        // Analyze ingredients if available
        if (spoonacularProduct.ingredientsText) {
          try {
            const analysis = await analyzeIngredients(
              spoonacularProduct.ingredientsText,
              spoonacularProduct.productName || "Unknown Product",
              'en',
              userAIProvider,
              userId
            );
            spoonacularProduct.processingScore = analysis.score;
            spoonacularProduct.processingExplanation = analysis.explanation;
          } catch (error) {
            console.error("Failed to analyze Spoonacular ingredients:", error);
            spoonacularProduct.processingExplanation = "Unable to analyze ingredients at this time";
          }

          // Analyze production process
          try {
            const productionProcess = await analyzeProductionProcess(
              spoonacularProduct.ingredientsText,
              spoonacularProduct.productName || "Unknown Product",
              spoonacularProduct.nutriments || {},
              'en',
              userAIProvider,
              userId
            );
            spoonacularProduct.productionProcess = productionProcess;
          } catch (error) {
            console.error("Failed to analyze Spoonacular production process:", error);
            spoonacularProduct.productionProcess = "Unable to analyze production process at this time";
          }
        }

        // Analyze glycemic index if we have nutrition data
        if (spoonacularProduct.nutriments) {
          try {
            const glycemicAnalysis = await analyzeGlycemicIndex(
              spoonacularProduct.ingredientsText || "",
              spoonacularProduct.productName || "Unknown Product",
              spoonacularProduct.nutriments,
              'en',
              userAIProvider,
              userId
            );
            spoonacularProduct.glycemicIndex = glycemicAnalysis.glycemicIndex;
            spoonacularProduct.glycemicLoad = glycemicAnalysis.glycemicLoad;
            spoonacularProduct.glycemicExplanation = glycemicAnalysis.explanation;
          } catch (error) {
            console.error("Failed to analyze Spoonacular glycemic index:", error);
            spoonacularProduct.glycemicExplanation = "Unable to analyze glycemic impact at this time";
          }
        }

        console.log('Found sufficient product data in Spoonacular');
        return { product: spoonacularProduct, source: 'Spoonacular' };
      }
    }
  } catch (error) {
    console.error('Spoonacular lookup failed:', error);
  }

  // 5. Leda (Quinary)
  try {
    console.log('5. Trying Leda (Quinary)...');
    const ledaProduct = await fetchProductFromLeda(barcode);
    
    if (ledaProduct) {
      // Check if product data is sufficient
      if (!isProductDataSufficient(ledaProduct)) {
        console.log('Leda product has insufficient data, continuing cascade...');
      } else {
        // Analyze ingredients if available
        if (ledaProduct.ingredientsText) {
          try {
            const analysis = await analyzeIngredients(
              ledaProduct.ingredientsText,
              ledaProduct.productName || "Unknown Product",
              'en',
              userAIProvider,
              userId
            );
            ledaProduct.processingScore = analysis.score;
            ledaProduct.processingExplanation = analysis.explanation;
          } catch (error) {
            console.error("Failed to analyze Leda ingredients:", error);
            ledaProduct.processingExplanation = "Unable to analyze ingredients at this time";
          }

          // Analyze production process
          try {
            const productionProcess = await analyzeProductionProcess(
              ledaProduct.ingredientsText,
              ledaProduct.productName || "Unknown Product",
              ledaProduct.nutriments || {},
              'en',
              userAIProvider,
              userId
            );
            ledaProduct.productionProcess = productionProcess;
          } catch (error) {
            console.error("Failed to analyze Leda production process:", error);
            ledaProduct.productionProcess = "Unable to analyze production process at this time";
          }
        }

        // Analyze glycemic index if we have nutrition data
        if (ledaProduct.nutriments) {
          try {
            const glycemicAnalysis = await analyzeGlycemicIndex(
              ledaProduct.ingredientsText || "",
              ledaProduct.productName || "Unknown Product",
              ledaProduct.nutriments,
              'en',
              userAIProvider,
              userId
            );
            ledaProduct.glycemicIndex = glycemicAnalysis.glycemicIndex;
            ledaProduct.glycemicLoad = glycemicAnalysis.glycemicLoad;
            ledaProduct.glycemicExplanation = glycemicAnalysis.explanation;
          } catch (error) {
            console.error("Failed to analyze Leda glycemic index:", error);
            ledaProduct.glycemicExplanation = "Unable to analyze glycemic impact at this time";
          }
        }

        console.log('Found sufficient product data in Leda');
        return { product: ledaProduct, source: 'Leda' };
      }
    }
  } catch (error) {
    console.error('Leda lookup failed:', error);
  }

  // 6. USDA FoodData Central (Senary)
  try {
    console.log('6. Trying USDA FoodData Central (Senary)...');
    const usdaProduct = await fetchProductFromUSDA(barcode);
    
    if (usdaProduct) {
      // Track product name if found
      if (usdaProduct.productName && !foundProductNames.includes(usdaProduct.productName)) {
        foundProductNames.push(usdaProduct.productName);
        console.log(`Collected product name from USDA: ${usdaProduct.productName}`);
      }

      // Check if product data is sufficient
      if (!isProductDataSufficient(usdaProduct)) {
        console.log('USDA product has insufficient data, continuing cascade...');
      } else {
        // Analyze ingredients if available
        if (usdaProduct.ingredientsText) {
          try {
            const analysis = await analyzeIngredients(
              usdaProduct.ingredientsText,
              usdaProduct.productName || "Unknown Product",
              'en',
              userAIProvider,
              userId
            );
            usdaProduct.processingScore = analysis.score;
            usdaProduct.processingExplanation = analysis.explanation;
          } catch (error) {
            console.error("Failed to analyze USDA ingredients:", error);
            usdaProduct.processingExplanation = "Unable to analyze ingredients at this time";
          }

          // Analyze production process
          try {
            const productionProcess = await analyzeProductionProcess(
              usdaProduct.ingredientsText,
              usdaProduct.productName || "Unknown Product",
              usdaProduct.nutriments || {},
              'en',
              userAIProvider,
              userId
            );
            usdaProduct.productionProcess = productionProcess;
          } catch (error) {
            console.error("Failed to analyze USDA production process:", error);
            usdaProduct.productionProcess = "Unable to analyze production process at this time";
          }
        }

        // Analyze glycemic index if we have nutrition data
        if (usdaProduct.nutriments) {
          try {
            const glycemicAnalysis = await analyzeGlycemicIndex(
              usdaProduct.ingredientsText || "",
              usdaProduct.productName || "Unknown Product",
              usdaProduct.nutriments,
              'en',
              userAIProvider,
              userId
            );
            usdaProduct.glycemicIndex = glycemicAnalysis.glycemicIndex;
            usdaProduct.glycemicLoad = glycemicAnalysis.glycemicLoad;
            usdaProduct.glycemicExplanation = glycemicAnalysis.explanation;
          } catch (error) {
            console.error("Failed to analyze USDA glycemic index:", error);
            usdaProduct.glycemicExplanation = "Unable to analyze glycemic impact at this time";
          }
        }

        console.log('Found sufficient product data in USDA FoodData Central');
        return { product: usdaProduct, source: 'USDA FoodData Central' };
      }
    }
  } catch (error) {
    console.error('USDA lookup failed:', error);
  }

  // 7. FoodDB.ca
  try {
    console.log('7. Trying FoodDB.ca...');
    const foodDBCAProduct = await fetchProductFromFoodDBCA(barcode);
    
    if (foodDBCAProduct) {
      // Check if product data is sufficient
      if (!isProductDataSufficient(foodDBCAProduct)) {
        console.log('FoodDB.ca product has insufficient data, continuing cascade...');
      } else {
        // Analyze ingredients if available
        if (foodDBCAProduct.ingredientsText) {
          try {
            const analysis = await analyzeIngredients(
              foodDBCAProduct.ingredientsText,
              foodDBCAProduct.productName || "Unknown Product",
              'en',
              userAIProvider,
              userId
            );
            foodDBCAProduct.processingScore = analysis.score;
            foodDBCAProduct.processingExplanation = analysis.explanation;
          } catch (error) {
            console.error("Failed to analyze FoodDB.ca ingredients:", error);
            foodDBCAProduct.processingExplanation = "Unable to analyze ingredients at this time";
          }

          // Analyze production process
          try {
            const productionProcess = await analyzeProductionProcess(
              foodDBCAProduct.ingredientsText,
              foodDBCAProduct.productName || "Unknown Product",
              foodDBCAProduct.nutriments || {},
              'en',
              userAIProvider,
              userId
            );
            foodDBCAProduct.productionProcess = productionProcess;
          } catch (error) {
            console.error("Failed to analyze FoodDB.ca production process:", error);
            foodDBCAProduct.productionProcess = "Unable to analyze production process at this time";
          }
        }

        // Analyze glycemic index if we have nutrition data
        if (foodDBCAProduct.nutriments) {
          try {
            const glycemicAnalysis = await analyzeGlycemicIndex(
              foodDBCAProduct.ingredientsText || "",
              foodDBCAProduct.productName || "Unknown Product",
              foodDBCAProduct.nutriments,
              'en',
              userAIProvider,
              userId
            );
            foodDBCAProduct.glycemicIndex = glycemicAnalysis.glycemicIndex;
            foodDBCAProduct.glycemicLoad = glycemicAnalysis.glycemicLoad;
            foodDBCAProduct.glycemicExplanation = glycemicAnalysis.explanation;
          } catch (error) {
            console.error("Failed to analyze FoodDB.ca glycemic index:", error);
            foodDBCAProduct.glycemicExplanation = "Unable to analyze glycemic impact at this time";
          }
        }

        console.log('Found sufficient product data in FoodDB.ca');
        return { product: foodDBCAProduct, source: 'FoodDB.ca' };
      }
    }
  } catch (error) {
    console.error('FoodDB.ca lookup failed:', error);
  }

  // 8. USDA FDC
  try {
    console.log('8. Trying USDA FDC...');
    const usdaFDCProduct = await fetchProductFromUSDAFDC(barcode);
    
    if (usdaFDCProduct) {
      // Analyze ingredients if available
      if (usdaFDCProduct.ingredientsText) {
        try {
          const analysis = await analyzeIngredients(
            usdaFDCProduct.ingredientsText,
            usdaFDCProduct.productName || "Unknown Product",
            'en',
            userAIProvider,
            userId
          );
          usdaFDCProduct.processingScore = analysis.score;
          usdaFDCProduct.processingExplanation = analysis.explanation;
        } catch (error) {
          console.error("Failed to analyze USDA FDC ingredients:", error);
          usdaFDCProduct.processingExplanation = "Unable to analyze ingredients at this time";
        }

        // Analyze production process if available
        if (usdaFDCProduct.ingredientsText) {
          try {
            const productionProcess = await analyzeProductionProcess(
              usdaFDCProduct.ingredientsText,
              usdaFDCProduct.productName || "Unknown Product",
              usdaFDCProduct.nutriments || {},
              'en',
              userAIProvider,
              userId
            );
            usdaFDCProduct.productionProcess = productionProcess;
          } catch (error) {
            console.error("Failed to analyze USDA FDC production process:", error);
            usdaFDCProduct.productionProcess = "Unable to analyze production process at this time";
          }
        }

        // Analyze glycemic index if we have nutrition data
        if (usdaFDCProduct.nutriments) {
          try {
            const glycemicAnalysis = await analyzeGlycemicIndex(
              usdaFDCProduct.ingredientsText || "",
              usdaFDCProduct.productName || "Unknown Product",
              usdaFDCProduct.nutriments,
              'en',
              userAIProvider,
              userId
            );
            usdaFDCProduct.glycemicIndex = glycemicAnalysis.glycemicIndex;
            usdaFDCProduct.glycemicLoad = glycemicAnalysis.glycemicLoad;
            usdaFDCProduct.glycemicExplanation = glycemicAnalysis.explanation;
          } catch (error) {
            console.error("Failed to analyze USDA FDC glycemic index:", error);
            usdaFDCProduct.glycemicExplanation = "Unable to analyze glycemic impact at this time";
          }
        }
      }

      console.log('Found product in USDA FDC');
      return { product: usdaFDCProduct, source: 'USDA FDC' };
    }
  } catch (error) {
    console.error('USDA FDC lookup failed:', error);
  }

  // 9. OpenNutrition
  try {
    console.log('9. Trying OpenNutrition...');
    const openNutritionProduct = await fetchProductFromOpenNutrition(barcode);
    
    if (openNutritionProduct) {
      // Analyze ingredients if available
      if (openNutritionProduct.ingredientsText) {
        try {
          const analysis = await analyzeIngredients(
            openNutritionProduct.ingredientsText,
            openNutritionProduct.productName || "Unknown Product",
            'en',
            userAIProvider,
            userId
          );
          openNutritionProduct.processingScore = analysis.score;
          openNutritionProduct.processingExplanation = analysis.explanation;
        } catch (error) {
          console.error("Failed to analyze OpenNutrition ingredients:", error);
          openNutritionProduct.processingExplanation = "Unable to analyze ingredients at this time";
        }

        // Analyze production process if available
        if (openNutritionProduct.ingredientsText) {
          try {
            const productionProcess = await analyzeProductionProcess(
              openNutritionProduct.ingredientsText,
              openNutritionProduct.productName || "Unknown Product",
              openNutritionProduct.nutriments || {},
              'en',
              userAIProvider,
              userId
            );
            openNutritionProduct.productionProcess = productionProcess;
          } catch (error) {
            console.error("Failed to analyze OpenNutrition production process:", error);
            openNutritionProduct.productionProcess = "Unable to analyze production process at this time";
          }
        }

        // Analyze glycemic index if we have nutrition data
        if (openNutritionProduct.nutriments) {
          try {
            const glycemicAnalysis = await analyzeGlycemicIndex(
              openNutritionProduct.ingredientsText || "",
              openNutritionProduct.productName || "Unknown Product",
              openNutritionProduct.nutriments,
              'en',
              userAIProvider,
              userId
            );
            openNutritionProduct.glycemicIndex = glycemicAnalysis.glycemicIndex;
            openNutritionProduct.glycemicLoad = glycemicAnalysis.glycemicLoad;
            openNutritionProduct.glycemicExplanation = glycemicAnalysis.explanation;
          } catch (error) {
            console.error("Failed to analyze OpenNutrition glycemic index:", error);
            openNutritionProduct.glycemicExplanation = "Unable to analyze glycemic impact at this time";
          }
        }
      }

      console.log('Found product in OpenNutrition');
      return { product: openNutritionProduct, source: 'OpenNutrition' };
    }
  } catch (error) {
    console.error('OpenNutrition lookup failed:', error);
  }

  // 10. Nutritionix
  try {
    console.log('10. Trying Nutritionix...');
    const nutritionixProduct = await fetchProductFromNutritionix(barcode);
    
    if (nutritionixProduct) {
      // Try AI ingredient generation if we have product name but no ingredients
      if (!nutritionixProduct.ingredientsText) {
        const aiGenerated = await attemptAIIngredientGeneration(nutritionixProduct, userAIProvider, userId);
        if (aiGenerated) {
          console.log('Enhanced Nutritionix product with AI-generated ingredients');
        }
      }
      
      // Analyze ingredients if available
      if (nutritionixProduct.ingredientsText) {
        try {
          const analysis = await analyzeIngredients(
            nutritionixProduct.ingredientsText,
            nutritionixProduct.productName || "Unknown Product",
            'en',
            userAIProvider,
            userId
          );
          nutritionixProduct.processingScore = analysis.score;
          nutritionixProduct.processingExplanation = analysis.explanation;
        } catch (error) {
          console.error("Failed to analyze Nutritionix ingredients:", error);
          nutritionixProduct.processingExplanation = "Unable to analyze ingredients at this time";
        }

        // Analyze production process if available
        if (nutritionixProduct.ingredientsText) {
          try {
            const productionProcess = await analyzeProductionProcess(
              nutritionixProduct.ingredientsText,
              nutritionixProduct.productName || "Unknown Product",
              nutritionixProduct.nutriments || {},
              'en',
              userAIProvider,
              userId
            );
            nutritionixProduct.productionProcess = productionProcess;
          } catch (error) {
            console.error("Failed to analyze Nutritionix production process:", error);
            nutritionixProduct.productionProcess = "Unable to analyze production process at this time";
          }
        }

        // Analyze glycemic index if we have nutrition data
        if (nutritionixProduct.nutriments) {
          try {
            const glycemicAnalysis = await analyzeGlycemicIndex(
              nutritionixProduct.ingredientsText || "",
              nutritionixProduct.productName || "Unknown Product",
              nutritionixProduct.nutriments,
              'en',
              userAIProvider,
              userId
            );
            nutritionixProduct.glycemicIndex = glycemicAnalysis.glycemicIndex;
            nutritionixProduct.glycemicLoad = glycemicAnalysis.glycemicLoad;
            nutritionixProduct.glycemicExplanation = glycemicAnalysis.explanation;
          } catch (error) {
            console.error("Failed to analyze Nutritionix glycemic index:", error);
            nutritionixProduct.glycemicExplanation = "Unable to analyze glycemic impact at this time";
          }
        }
      }

      console.log('Found product in Nutritionix');
      return { product: nutritionixProduct, source: 'Nutritionix' };
    }
  } catch (error) {
    console.error('Nutritionix lookup failed:', error);
  }

  // 11. API Ninjas
  try {
    console.log('11. Trying API Ninjas...');
    const apiNinjasProduct = await fetchProductFromAPINinjas(barcode);
    
    if (apiNinjasProduct) {
      // Try AI ingredient generation if we have product name but no ingredients
      if (!apiNinjasProduct.ingredientsText) {
        const aiGenerated = await attemptAIIngredientGeneration(apiNinjasProduct, userAIProvider, userId);
        if (aiGenerated) {
          console.log('Enhanced API Ninjas product with AI-generated ingredients');
        }
      }
      
      // Analyze ingredients if available
      if (apiNinjasProduct.ingredientsText) {
        try {
          const analysis = await analyzeIngredients(
            apiNinjasProduct.ingredientsText,
            apiNinjasProduct.productName || "Unknown Product",
            'en',
            userAIProvider,
            userId
          );
          apiNinjasProduct.processingScore = analysis.score;
          apiNinjasProduct.processingExplanation = analysis.explanation;
        } catch (error) {
          console.error("Failed to analyze API Ninjas ingredients:", error);
          apiNinjasProduct.processingExplanation = "Unable to analyze ingredients at this time";
        }

        // Analyze production process if available
        if (apiNinjasProduct.ingredientsText) {
          try {
            const productionProcess = await analyzeProductionProcess(
              apiNinjasProduct.ingredientsText,
              apiNinjasProduct.productName || "Unknown Product",
              apiNinjasProduct.nutriments || {},
              'en',
              userAIProvider,
              userId
            );
            apiNinjasProduct.productionProcess = productionProcess;
          } catch (error) {
            console.error("Failed to analyze API Ninjas production process:", error);
            apiNinjasProduct.productionProcess = "Unable to analyze production process at this time";
          }
        }

        // Analyze glycemic index if we have nutrition data
        if (apiNinjasProduct.nutriments) {
          try {
            const glycemicAnalysis = await analyzeGlycemicIndex(
              apiNinjasProduct.ingredientsText || "",
              apiNinjasProduct.productName || "Unknown Product",
              apiNinjasProduct.nutriments,
              'en',
              userAIProvider,
              userId
            );
            apiNinjasProduct.glycemicIndex = glycemicAnalysis.glycemicIndex;
            apiNinjasProduct.glycemicLoad = glycemicAnalysis.glycemicLoad;
            apiNinjasProduct.glycemicExplanation = glycemicAnalysis.explanation;
          } catch (error) {
            console.error("Failed to analyze API Ninjas glycemic index:", error);
            apiNinjasProduct.glycemicExplanation = "Unable to analyze glycemic impact at this time";
          }
        }
      }

      console.log('Found product in API Ninjas');
      return { product: apiNinjasProduct, source: 'API Ninjas' };
    }
  } catch (error) {
    console.error('API Ninjas lookup failed:', error);
  }

  // 12. FoodData Central (USDA)
  try {
    console.log('12. Trying FoodData Central (USDA)...');
    const foodDataCentralProduct = await fetchProductFromFoodDataCentral(barcode);
    
    if (foodDataCentralProduct) {
      // Try AI ingredient generation if we have product name but no ingredients
      if (!foodDataCentralProduct.ingredientsText) {
        const aiGenerated = await attemptAIIngredientGeneration(foodDataCentralProduct, userAIProvider, userId);
        if (aiGenerated) {
          console.log('Enhanced FoodData Central product with AI-generated ingredients');
        }
      }
      
      // Analyze ingredients if available
      if (foodDataCentralProduct.ingredientsText) {
        try {
          const analysis = await analyzeIngredients(
            foodDataCentralProduct.ingredientsText,
            foodDataCentralProduct.productName || "Unknown Product"
          );
          foodDataCentralProduct.processingScore = analysis.score;
          foodDataCentralProduct.processingExplanation = analysis.explanation;
        } catch (error) {
          console.error("Failed to analyze FoodData Central ingredients:", error);
          foodDataCentralProduct.processingExplanation = "Unable to analyze ingredients at this time";
        }
      }

      console.log('Found product in FoodData Central');
      return { product: foodDataCentralProduct, source: 'FoodData Central' };
    }
  } catch (error) {
    console.error('FoodData Central lookup failed:', error);
  }

  // 13. EFSA (European Food Safety Authority)
  try {
    console.log('13. Trying EFSA (European Food Safety Authority)...');
    const efsaProduct = await fetchProductFromEFSA(barcode);
    
    if (efsaProduct) {
      // Try AI ingredient generation if we have product name but no ingredients
      if (!efsaProduct.ingredientsText) {
        const aiGenerated = await attemptAIIngredientGeneration(efsaProduct, userAIProvider, userId);
        if (aiGenerated) {
          console.log('Enhanced EFSA product with AI-generated ingredients');
        }
      }
      
      // Analyze ingredients if available
      if (efsaProduct.ingredientsText) {
        try {
          const analysis = await analyzeIngredients(
            efsaProduct.ingredientsText,
            efsaProduct.productName || "Unknown Product"
          );
          efsaProduct.processingScore = analysis.score;
          efsaProduct.processingExplanation = analysis.explanation;
        } catch (error) {
          console.error("Failed to analyze EFSA ingredients:", error);
          efsaProduct.processingExplanation = "Unable to analyze ingredients at this time";
        }
      }

      console.log('Found product in EFSA');
      return { product: efsaProduct, source: 'EFSA' };
    }
  } catch (error) {
    console.error('EFSA lookup failed:', error);
  }

  // 14. Health Canada Food Database
  try {
    console.log('14. Trying Health Canada Food Database...');
    const healthCanadaProduct = await fetchProductFromHealthCanada(barcode);
    
    if (healthCanadaProduct) {
      // Try AI ingredient generation if we have product name but no ingredients
      if (!healthCanadaProduct.ingredientsText) {
        const aiGenerated = await attemptAIIngredientGeneration(healthCanadaProduct, userAIProvider, userId);
        if (aiGenerated) {
          console.log('Enhanced Health Canada product with AI-generated ingredients');
        }
      }
      
      // Analyze ingredients if available
      if (healthCanadaProduct.ingredientsText) {
        try {
          const analysis = await analyzeIngredients(
            healthCanadaProduct.ingredientsText,
            healthCanadaProduct.productName || "Unknown Product"
          );
          healthCanadaProduct.processingScore = analysis.score;
          healthCanadaProduct.processingExplanation = analysis.explanation;
        } catch (error) {
          console.error("Failed to analyze Health Canada ingredients:", error);
          healthCanadaProduct.processingExplanation = "Unable to analyze ingredients at this time";
        }
      }

      console.log('Found product in Health Canada');
      return { product: healthCanadaProduct, source: 'Health Canada' };
    }
  } catch (error) {
    console.error('Health Canada lookup failed:', error);
  }

  // 15. EAN Search
  try {
    console.log('15. Trying EAN Search...');
    const eanSearchProduct = await fetchProductFromEANSearch(barcode);
    
    if (eanSearchProduct) {
      console.log('Found product in EAN Search');
      return { product: eanSearchProduct, source: 'EAN Search' };
    }
  } catch (error) {
    console.error('EAN Search lookup failed:', error);
  }

  // 16. UPC Database
  try {
    console.log('16. Trying UPC Database...');
    const upcProduct = await fetchProductFromUPCDatabase(barcode);
    
    if (upcProduct) {
      // Track product name if found
      if (upcProduct.productName && !foundProductNames.includes(upcProduct.productName)) {
        foundProductNames.push(upcProduct.productName);
        console.log(`Collected product name from UPC Database: ${upcProduct.productName}`);
      }

      // Debug: Log UPC Database data quality
      console.log('UPC Database Data Quality Check:');
      console.log(`- Product Name: ${upcProduct.productName || 'MISSING'}`);
      console.log(`- Brands: ${upcProduct.brands || 'MISSING'}`);
      console.log(`- Ingredients: ${upcProduct.ingredientsText ? `${upcProduct.ingredientsText.length} chars` : 'MISSING'}`);

      // Try AI ingredient generation if missing ingredients
      const aiGenerated = await attemptAIIngredientGeneration(upcProduct, userAIProvider, userId);
      if (aiGenerated) {
        console.log('Enhanced UPC Database product with AI-generated ingredients');
      }

      console.log('Found product in UPC Database');
      return { product: upcProduct, source: 'UPC Database' };
    }
  } catch (error) {
    console.error('UPC Database lookup failed:', error);
  }

  // 17. Text search fallback using collected product names
  if (foundProductNames.length > 0) {
    console.log(`Attempting text search fallback with collected product names: ${foundProductNames.join(', ')}`);
    
    // Try each collected product name for text search
    for (const productName of foundProductNames) {
      try {
        console.log(`Trying text search for product name: ${productName}`);
        const textSearchResult = await searchProductByText(productName, undefined, userId);
        
        if (textSearchResult.product) {
          console.log(`Successfully found product via text search using name: ${productName}`);
          
          // Try AI ingredient generation if text search product lacks ingredients
          const aiGenerated = await attemptAIIngredientGeneration(textSearchResult.product, userAIProvider, userId);
          if (aiGenerated) {
            console.log('Enhanced text search result with AI-generated ingredients');
          }
          
          // Update the barcode to match the original barcode searched
          textSearchResult.product.barcode = barcode;
          return {
            product: textSearchResult.product,
            source: `${textSearchResult.source} (via text search fallback)`,
            error: undefined
          };
        }
      } catch (error) {
        console.error(`Text search failed for product name "${productName}":`, error);
      }
    }
    
    console.log('Text search fallback failed for all collected product names');
  }

  // 18. All lookups failed
  console.log('All database lookups failed for barcode:', barcode);
  return { 
    product: null, 
    source: 'none',
    error: 'Product not found in any database. You can add this product manually.'
  };
}