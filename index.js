import axios from 'axios';
import * as cheerio from 'cheerio';
import iconv from 'iconv-lite';
import fs from 'fs';
import path from 'path';

const url = 'https://www.motorcyclespecs.co.za/Manufacturer.htm';
const ignoredBrands =["Classic Bikes", "Custom Bikes", "Individual", "Racing Bikes", "Designs", "Video", "Technical", "Converter", "Links"]

// Decode HTML response with correct encoding
function decodeHtmlResponse(response) {
  // Convert response to Buffer (arraybuffer can already be converted to buffer)
  const buffer = Buffer.from(response.data);
  
  // Try Windows-1252 (CP1252) first, as most old sites use it
  // Windows-1252 is an extended version of ISO-8859-1 and supports special characters
  try {
    return iconv.decode(buffer, 'win1252');
  } catch (e) {
    try {
      // If Windows-1252 doesn't work, try ISO-8859-1
      return iconv.decode(buffer, 'iso-8859-1');
    } catch (e2) {
      // Last resort: try UTF-8
      return iconv.decode(buffer, 'utf8');
    }
  }
}

// Clean text: remove \n, \r, \t characters and excessive whitespace
function cleanText(text) {
  if (!text) return text;
  
  // Decode HTML entities (cheerio already does this, but extra safety)
  let cleaned = text
    .replace(/\n/g, ' ')           // \n -> space
    .replace(/\r/g, ' ')           // \r -> space
    .replace(/\t/g, ' ')           // \t -> space
    .replace(/\s+/g, ' ')          // Multiple spaces -> single space
    .trim();                        // Remove leading and trailing spaces
  
  return cleaned;
}

// Sanitize file name (remove special characters)
function sanitizeFileName(fileName) {
  return fileName
    .replace(/[^a-zA-Z0-9._-]/g, '_')  // Replace special characters with _
    .replace(/_+/g, '_')                 // Multiple _ -> single _
    .replace(/^_|_$/g, '');              // Remove leading and trailing _
}

// Slugify text (for keys)
function slugify(text) {
  if (!text) return '';
  
  return text
    .toLowerCase()                        // Convert to lowercase
    .trim()                               // Remove leading and trailing spaces
    .replace(/[^\w\s-]/g, '')            // Remove special characters
    .replace(/[\s_-]+/g, '_')            // Replace spaces, dashes and underscores with _
    .replace(/^-+|-+$/g, '');            // Remove leading and trailing dashes
}

// Validate spec name
function isValidSpecName(name) {
  if (!name || !name.trim()) return false;
  
  const trimmedName = name.trim();
  
  // Filter spec names containing invalid keywords
  const invalidKeywords = [
    'Classic Bikes',
    'Custom Bikes',
    'Individual',
    'Racing Bikes',
    'Video',
    'Technical',
    'Complete Manufacturer List',
    'adsbygoogle',
    'Manufacturer',
    'Contact',
    'Terms of Use',
    'Policy',
    'Links'
  ];
  
  // Return false if contains any invalid keyword
  for (const keyword of invalidKeywords) {
    if (trimmedName.includes(keyword)) return false;
  }
  
  // Very long spec names are probably HTML content - filter them
  if (trimmedName.length > 50) return false;
  
  // Spec names with too many line breaks are probably HTML content - filter them
  if ((trimmedName.match(/\n/g) || []).length > 2) return false;
  
  // List of common spec names
  const commonSpecNames = [
    'Make', 'Model', 'Year', 'Engine', 'Capacity', 'Bore x Stroke', 'Compression Ratio',
    'Cooling System', 'Fuel System', 'Induction', 'Ignition', 'Starting', 'Max Power', 'Max Torque', 
    'Transmission', 'Final Drive', 'Front Suspension', 'Rear Suspension', 'Front Brakes', 'Rear Brakes',
    'Wheels', 'Front Tyre', 'Rear Tyre', 'Front Tire', 'Rear Tire', 'Dimensions', 'Wheelbase', 
    'Seat Height', 'Dry Weight', 'Wet Weight', 'Fuel Capacity', 'Colours', 'Colors', 'Review', 
    'Make Model', 'Make/Model', 'Front Wheel Travel', 'Rear Wheel Travel', 'Frame', 'Exhaust'
  ];
  
  // If it's a common spec name, accept immediately
  for (const commonName of commonSpecNames) {
    if (trimmedName === commonName) return true;
  }
  
  // Otherwise, accept if spec name is reasonable length and consists of alphanumeric characters
  return trimmedName.length < 30 && /^[a-zA-Z0-9\s\-\/\(\)]+$/.test(trimmedName);
}

// Extract model specifications (from all tables)
async function extractModelSpecs(model) {
  const specs = {};
  
  try {
    // Fetch model page
    const modelResponse = await axios.get(model.url, {
      responseType: 'arraybuffer'
    });
    const modelHtml = decodeHtmlResponse(modelResponse);
    const $model = cheerio.load(modelHtml, { decodeEntities: false });
    
    // Iterate through all tables (safer approach)
    $model('table').each((index, table) => {
      const $table = $model(table);
      
      // Iterate through all tr elements in the table
      $table.find('tr').each((rowIndex, row) => {
        const $row = $model(row);
        const $tds = $row.find('td');
        
        if ($tds.length < 2) return; // Must have at least 2 td elements
        
        // First td's font element text -> spec name
        const $firstTd = $model($tds[0]);
        const $keyFont = $firstTd.find('font');
        let specName = $keyFont.length > 0 ? $keyFont.text() : $firstTd.text();
        specName = cleanText(specName);
        
        // Validate spec name
        if (!isValidSpecName(specName)) return;
        
        // Second td's font element text -> spec value
        const $secondTd = $model($tds[1]);
        const $valueFont = $secondTd.find('font');
        let specValue = $valueFont.length > 0 ? $valueFont.text() : $secondTd.text();
        specValue = cleanText(specValue);
        
        // Skip if spec value is missing or too long
        if (!specValue || specValue.length > 200) return;
        
        // Slugify the key
        const key = slugify(specName);
        
        // Add property (duplicate check - use first found value)
        if (key && !specs[key]) {
          specs[key] = specValue;
        }
      });
    });
    
    console.log(`      ${Object.keys(specs).length} specs extracted: ${model.name}`);
  } catch (error) {
    console.error(`    Failed to extract model specs (${model.name}):`, error.message);
  }
  
  return specs;
}

// Download brand logo
async function downloadBrandLogo(logoUrl, brandName) {
  const logo = {
    local: '',
    live: ''
  };
  
  if (!logoUrl) {
    return logo;
  }
  
  try {
    console.log(`    Downloading logo: ${brandName}`);
    
    // Get file extension
    let ext = '.jpg'; // Default extension
    try {
      const urlObj = new URL(logoUrl);
      ext = path.extname(urlObj.pathname) || '.jpg';
    } catch (e) {
      // If URL cannot be parsed, extract extension directly from URL
      const match = logoUrl.match(/\.(jpg|jpeg|png|gif|webp)$/i);
      if (match) {
        ext = `.${match[1].toLowerCase()}`;
      }
    }
    
    // Create file name: {brandName}{ext}
    const sanitizedBrandName = sanitizeFileName(brandName);
    const fileName = `${sanitizedBrandName}${ext}`;
    
    // Create folder structure: images/logos/
    const logoDir = path.join('images', 'logos');
    
    // File path (local)
    const filePath = path.join(logoDir, fileName);
    
    // Relative path (./images/logos/...)
    const relativePath = `./images/logos/${fileName}`;
    
    // File existence check - if exists, SKIP COMPLETELY (don't download)
    if (fs.existsSync(filePath)) {
      // File already exists, just add paths
      logo.local = relativePath;
      logo.live = logoUrl;
      console.log(`      Logo already exists, skipped: ${fileName}`);
      return logo;
    }
    
    // Create folder if it doesn't exist
    if (!fs.existsSync(logoDir)) {
      fs.mkdirSync(logoDir, { recursive: true });
    }
    
    // Download logo (only if file doesn't exist)
    const logoResponse = await axios.get(logoUrl, {
      responseType: 'arraybuffer'
    });
    
    // Save file (only if file doesn't exist)
    fs.writeFileSync(filePath, logoResponse.data);
    
    // Save relative path (local)
    logo.local = relativePath;
    
    // Save live URL
    logo.live = logoUrl;
    
    console.log(`      Logo downloaded: ${fileName}`);
  } catch (error) {
    console.error(`    Failed to download logo (${brandName}):`, error.message);
    // Save live URL even if there's an error
    logo.live = logoUrl;
  }
  
  return logo;
}

// Download model images
async function downloadModelImages(model, brandName) {
  const images = {
    local: [],
    live: []
  };
  
  try {
    console.log(`    Downloading images: ${model.name}`);
    
    // Extract brand name from model URL
    // URL format: /model/{brandName}/{modelName} or https://.../model/{brandName}/{modelName}
    let actualBrandName = brandName; // Use passed brand name as default
    try {
      const urlObj = new URL(model.url);
      const pathParts = urlObj.pathname.split('/').filter(p => p);
      // pathParts: ['model', 'brandName', 'modelName.html']
      if (pathParts.length >= 2 && pathParts[0] === 'model') {
        actualBrandName = decodeURIComponent(pathParts[1]); // Get brand name from URL
      }
    } catch (e) {
      // If URL cannot be parsed, parse as string
      const modelMatch = model.url.match(/\/model\/([^\/]+)\//);
      if (modelMatch) {
        actualBrandName = decodeURIComponent(modelMatch[1]);
      }
    }
    
    // Fetch model page
    const modelResponse = await axios.get(model.url, {
      responseType: 'arraybuffer'
    });
    const modelHtml = decodeHtmlResponse(modelResponse);
    const $model = cheerio.load(modelHtml, { decodeEntities: false });
    
    // Find images (from Gallery folder)
    const imageUrls = [];
    $model('img[src*="Gallery"]').each((index, element) => {
      const src = $model(element).attr('src');
      if (!src) return;
      
      // Convert relative URL to absolute URL
      let imageUrl = '';
      if (src.startsWith('http')) {
        imageUrl = src;
      } else if (src.startsWith('../../Gallery/')) {
        // ../../Gallery/image.jpg -> https://www.motorcyclespecs.co.za/Gallery/image.jpg
        imageUrl = `https://www.motorcyclespecs.co.za/${src.replace(/\.\.\/\.\.\//, '')}`;
      } else if (src.startsWith('../Gallery/')) {
        // ../Gallery/image.jpg
        imageUrl = `https://www.motorcyclespecs.co.za/${src.replace(/\.\.\//, '')}`;
      } else if (src.startsWith('/Gallery/')) {
        // /Gallery/image.jpg
        imageUrl = `https://www.motorcyclespecs.co.za${src}`;
      } else if (src.includes('Gallery')) {
        // Other formats containing Gallery
        const galleryIndex = src.indexOf('Gallery');
        imageUrl = `https://www.motorcyclespecs.co.za/${src.substring(galleryIndex)}`;
      }
      
      if (imageUrl && !imageUrls.includes(imageUrl)) {
        imageUrls.push(imageUrl);
      }
    });
    
    // Download each image
    for (let i = 0; i < imageUrls.length; i++) {
      const imageUrl = imageUrls[i];
      try {
        // Get file extension
        let ext = '.jpg'; // Default extension
        try {
          const urlObj = new URL(imageUrl);
          ext = path.extname(urlObj.pathname) || '.jpg';
        } catch (e) {
          // If URL cannot be parsed, extract extension directly from URL
          const match = imageUrl.match(/\.(jpg|jpeg|png|gif|webp)$/i);
          if (match) {
            ext = `.${match[1].toLowerCase()}`;
          }
        }
        
        // Create file name: {imageNumber}{ext}
        const imageNumber = i + 1;
        const fileName = `${imageNumber}${ext}`;
        
        // Create folder structure: images/local/{brandName}/{modelName}/
        // Use brand name extracted from model URL
        const sanitizedBrandName = sanitizeFileName(actualBrandName);
        const sanitizedModelName = sanitizeFileName(model.name);
        const imageDir = path.join('images', 'local', sanitizedBrandName, sanitizedModelName);
        
        // File path (local) - create first for checking
        const filePath = path.join(imageDir, fileName);
        
        // Relative path (./images/local/...)
        const relativePath = `./images/local/${sanitizedBrandName}/${sanitizedModelName}/${fileName}`;
        
        // File existence check - if exists, SKIP COMPLETELY (don't download)
        if (fs.existsSync(filePath)) {
          // File already exists, just add paths and continue
          images.local.push(relativePath);
          images.live.push(imageUrl);
          console.log(`      Image ${imageNumber}/${imageUrls.length} already exists, skipped: ${fileName}`);
          continue; // Skip this image completely, move to next
        }
        
        // Create folder if it doesn't exist
        if (!fs.existsSync(imageDir)) {
          fs.mkdirSync(imageDir, { recursive: true });
        }
        
        // Download image (only if file doesn't exist)
        const imageResponse = await axios.get(imageUrl, {
          responseType: 'arraybuffer'
        });
        
        // Save file (only if file doesn't exist)
        fs.writeFileSync(filePath, imageResponse.data);
        
        // Save relative path (local)
        images.local.push(relativePath);
        
        // Save live URL
        images.live.push(imageUrl);
        
        console.log(`      Image ${imageNumber}/${imageUrls.length} downloaded: ${fileName}`);
      } catch (error) {
        // 404 error check - don't add images that return 404 to the list
        if (error.response && error.response.status === 404) {
          console.error(`      Image returned 404, skipped (${imageUrl})`);
        } else {
          console.error(`      Failed to download image (${imageUrl}):`, error.message);
        }
        // Don't add image to list on error (continue to next image)
        continue;
      }
    }
  } catch (error) {
    console.error(`    Failed to download model images (${model.name}):`, error.message);
  }
  
  return images;
}

async function scrapeBrands() {
  try {
    // Fetch main page (get as binary, then decode)
    const response = await axios.get(url, {
      responseType: 'arraybuffer'
    });
    const html = decodeHtmlResponse(response);
    const $ = cheerio.load(html, { decodeEntities: false });
    
    const links = [];
    $('td a[href^="bikes/"]').each((index, element) => {
      const href = $(element).attr('href');
      let text = $(element).text();
      text = cleanText(text); // Clean HTML characters
      if (href && text && !ignoredBrands.includes(text)) {
        links.push({
          url: href,
          text: text
        });
      }
    });
    
    console.log(`Found ${links.length} links total.`);
    console.log(`Starting model scraping for ${links.length} brands....`);
    
    // Array to hold all brand data
    const brandsData = [];
    
    // Process brands sequentially
    for (const link of links) {
      try {
        console.log(`\nProcessing brand: ${link.text}...`);
        
        const brandResponse = await axios.get(`https://www.motorcyclespecs.co.za/${link.url}`, {
          responseType: 'arraybuffer'
        });
        const brandHtml = decodeHtmlResponse(brandResponse);
        const $brand = cheerio.load(brandHtml, { decodeEntities: false });
        
        // Get brand name
        const brandName = link.text;
        const brandUrl = `https://www.motorcyclespecs.co.za/${link.url}`;
        
        // Capitalize first letter, lowercase the rest (like Yamaha)
        const brandNameCapitalized = brandName.charAt(0).toUpperCase() + brandName.slice(1).toLowerCase();
        // Lowercase version (like yamaha)
        const brandNameLowercase = brandName.toLowerCase();
        
        // Check if pagination exists: links in format BrandName2.html or brandname2.html?
        // (If page 2 exists, pagination exists)
        const pageNumbers = [];
        const pageLinks = [];
        
        // Add first page link
        pageLinks.push({
          pageNumber: 1,
          url: brandUrl
        });
        
        // Collect all pagination links from current page
        $brand('a[href]').each((index, element) => {
          const href = $brand(element).attr('href');
          if (!href) return;
          
          // Check for BrandName + Number + .html format (case-insensitive)
          // Examples: Yamaha2.html, yamaha2.html, Yamaha3.html, yamaha3.html
          const patterns = [
            new RegExp(`^${brandNameCapitalized}(\\d+)\\.html$`, 'i'), // Yamaha2.html
            new RegExp(`^${brandNameLowercase}(\\d+)\\.html$`, 'i'),  // yamaha2.html
            new RegExp(`^${brandName}(\\d+)\\.html$`, 'i')            // Original format
          ];
          
          for (const pattern of patterns) {
            const match = href.match(pattern);
            if (match) {
              const pageNumber = parseInt(match[1]);
              if (!pageNumbers.includes(pageNumber)) {
                pageNumbers.push(pageNumber);
                // Create page link
                const pageUrl = `https://www.motorcyclespecs.co.za/bikes/${href}`;
                pageLinks.push({
                  pageNumber: pageNumber,
                  url: pageUrl
                });
              }
              break;
            }
          }
        });
        
        // Sort page links by page number
        pageLinks.sort((a, b) => a.pageNumber - b.pageNumber);
        
        // Determine total number of pages
        const totalPages = pageNumbers.length > 0 ? Math.max(...pageNumbers) : 1;
        
        // Get HTML description (in <p align="left">)
        // Combine all <p align="left"> tags
        const descriptionParts = [];
        $brand('p[align="left"]').each((index, element) => {
          const description = $brand(element).html();
          if (description && description.trim().length > 0) {
            descriptionParts.push(description.trim());
          }
        });
        const htmlDescription = descriptionParts.length > 0 
          ? descriptionParts.join(' ') 
          : '';
        
        // Find logo URL (img src containing *logo*)
        let logoUrl = '';
        $brand('img[src*="logo" i]').each((index, element) => {
          const src = $brand(element).attr('src');
          if (src) {
            // Convert relative URLs to absolute URLs
            if (src.startsWith('http')) {
              logoUrl = src;
            } else if (src.startsWith('/')) {
              logoUrl = `https://www.motorcyclespecs.co.za${src}`;
            } else {
              logoUrl = `https://www.motorcyclespecs.co.za/bikes/${src}`;
            }
            return false; // Get first match and stop
          }
        });
        
        // Collect models (traverse all pages)
        const models = [];
        const seenModelLinks = new Set(); // For duplicate checking
        
        console.log(`Scanning ${pageLinks.length} pages for brand ${brandName}...`);
        
        for (const pageLink of pageLinks) {
          try {
            console.log(`  Processing page ${pageLink.pageNumber}/${totalPages}: ${pageLink.url}`);
            
            const pageResponse = await axios.get(pageLink.url, {
              responseType: 'arraybuffer'
            });
            const pageHtml = decodeHtmlResponse(pageResponse);
            const $page = cheerio.load(pageHtml, { decodeEntities: false });
            
            // Find td elements in tr (containing model links and years)
            $page('tr').each((index, row) => {
              const $row = $page(row);
              const $tds = $row.find('td');
              
              if ($tds.length < 2) return; // Must have at least 2 td elements (link and year)
              
              // First td should contain model link
              const $firstTd = $page($tds[0]);
              // Check different link formats: ../model/, /model/, model/
              const $link = $firstTd.find('a[href*="/model/"]');
              
              if ($link.length === 0) return; // Skip if no link
              
              let modelHref = $link.attr('href');
              if (!modelHref || !modelHref.includes('/model/')) return;
              
              // Keep URL encoded (don't decode!)
              // Example: ../model/AJP/AJP%20GALP%2050%20R.htm -> should stay encoded
              // Because real URLs work in encoded format
              
              // Convert relative link to absolute URL (keep encoded)
              let modelUrl = '';
              if (modelHref.startsWith('http')) {
                modelUrl = modelHref;
              } else if (modelHref.startsWith('../model/')) {
                // ../model/{brandName}/{modelName} format
                // Remove ../ but keep encoded characters
                modelUrl = `https://www.motorcyclespecs.co.za/${modelHref.replace('../', '')}`;
              } else if (modelHref.startsWith('/model/')) {
                // /model/{brandName}/{modelName} format
                modelUrl = `https://www.motorcyclespecs.co.za${modelHref}`;
              } else if (modelHref.startsWith('model/')) {
                // model/{brandName}/{modelName} format
                modelUrl = `https://www.motorcyclespecs.co.za/${modelHref}`;
              } else {
                // For other formats
                modelUrl = `https://www.motorcyclespecs.co.za/${modelHref.replace(/^\.\.\//, '')}`;
              }
              
              // Normalize URL for duplicate checking
              // Check both encoded and decoded versions
              // Because the same page might be encoded differently
              let normalizedUrl = modelUrl.toLowerCase().trim();
              
              // Also check decoded version (for duplicates)
              try {
                const decodedUrl = decodeURIComponent(normalizedUrl).toLowerCase().trim();
                // If decoded version is different, check both
                if (decodedUrl !== normalizedUrl) {
                  // Check both versions
                  if (seenModelLinks.has(normalizedUrl) || seenModelLinks.has(decodedUrl)) {
                    return; // This model is already added
                  }
                  // Add both versions
                  seenModelLinks.add(normalizedUrl);
                  seenModelLinks.add(decodedUrl);
                } else {
                  // If cannot decode, only check original URL
                  if (seenModelLinks.has(normalizedUrl)) {
                    return; // This model is already added
                  }
                  seenModelLinks.add(normalizedUrl);
                }
              } catch (e) {
                // If cannot decode, only check original URL
                if (seenModelLinks.has(normalizedUrl)) {
                  return; // This model is already added
                }
                seenModelLinks.add(normalizedUrl);
              }
              
              // Get model name
              let modelName = $link.text();
              modelName = cleanText(modelName);
              
              if (!modelName) return; // Skip if no model name
              
              // Second td should contain production year
              const $secondTd = $page($tds[1]);
              let productionYear = $secondTd.text();
              productionYear = cleanText(productionYear);
              
              // Add model data
              models.push({
                brand: brandName,
                name: modelName,
                url: modelUrl,
                productionYear: productionYear
              });
            });
            
          } catch (error) {
            console.error(`  Error processing page ${pageLink.pageNumber}:`, error.message);
          }
        }
        
        // Download logo
        const logo = await downloadBrandLogo(logoUrl, brandName);
        
        // Download images and extract specs for each model
        console.log(`Downloading images and extracting specs for ${models.length} models of brand ${brandName}...`);
        for (let i = 0; i < models.length; i++) {
          const model = models[i];
          console.log(`  Model ${i + 1}/${models.length}: ${model.name}`);
          
          // Download images
          const images = await downloadModelImages(model, brandName);
          model.images = images;
          
          // Extract specs
          const specs = await extractModelSpecs(model);
          model.specs = specs;
        }
        
        // Create brand data
        const brandData = {
          name: brandName,
          url: brandUrl,
          totalPages: totalPages,
          pageLinks: pageLinks,
          htmlDescription: htmlDescription,
          logo: logo,
          models: models
        };
        
        brandsData.push(brandData);
        
        console.log(`Brand ${brandName} processed. ${totalPages} pages, ${models.length} models found.`);
      } catch (error) {
        console.error(`Error processing brand ${link.text}:`, error.message);
      }
    }
    
    console.log(`\nAll brands processed!`);
    console.log(`Collected data for ${brandsData.length} brands total.`);
    
    // Save to JSON file
    const jsonData = JSON.stringify(brandsData, null, 2);
    fs.writeFileSync('brands-data.json', jsonData, 'utf8');
    console.log('Data saved to brands-data.json file.');
    
    return brandsData;
  } catch (error) {
    console.error('Error fetching main page:', error.message);
    throw error;
  }
}

// Run main function
scrapeBrands().then(() => {
  console.log('Scraping completed successfully!');
}).catch((error) => {
  console.error('Scraping error:', error.message);
}).finally(() => {
  console.log('Scraping finished!');
});