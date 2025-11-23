# Motorcycle Models Scraper

A comprehensive web scraper for collecting motorcycle brand and model data from [MotorcycleSpecs.co.za](https://www.motorcyclespecs.co.za/). This tool extracts detailed information about motorcycle brands, models, specifications, and images.

## 📊 Statistics

- **Total Brands**: 131
- **Total Models**: 11,283
- **Total Images**: 38,501

## 🚀 Features

- **Brand Information**: Extracts brand names, URLs, logos, and HTML descriptions
- **Model Data**: Collects model names, production years, and URLs
- **Specifications**: Extracts detailed technical specifications for each model
- **Images**: Downloads model images and brand logos
- **Pagination Support**: Handles multi-page brand listings automatically
- **Error Handling**: Skips 404 images and handles encoding issues gracefully
- **Duplicate Prevention**: Prevents duplicate model entries

## 📋 Prerequisites

- Node.js (v14 or higher)
- npm or yarn

## 🔧 Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd motorcycle-models-scrapper
```

2. Install dependencies:
```bash
npm install
```

## 💻 Usage

Run the scraper:
```bash
npm start
```

Or directly:
```bash
node index.js
```

The scraper will:
1. Fetch the main manufacturer page
2. Extract all brand links
3. For each brand:
   - Extract brand information (logo, description, pagination)
   - Collect all models from all pages
   - Download brand logo
   - For each model:
     - Download images
     - Extract technical specifications
4. Save all data to `brands-data.json`

## 📁 Output Structure

### Directory Structure

```
.
├── index.js
├── brands-data.json
├── images/
│   ├── logos/
│   │   └── {BrandName}.{ext}
│   └── local/
│       └── {BrandName}/
│           └── {ModelName}/
│               └── {1,2,3...}.{ext}
└── README.md
```

### JSON Data Structure

The output JSON file (`brands-data.json`) contains an array of brand objects with the following structure:

```json
[
  {
    "name": "Brand Name",
    "url": "https://www.motorcyclespecs.co.za/bikes/BrandName.html",
    "totalPages": 1,
    "pageLinks": [
      {
        "pageNumber": 1,
        "url": "https://www.motorcyclespecs.co.za/bikes/BrandName.html"
      }
    ],
    "htmlDescription": "Brand description HTML content",
    "logo": {
      "local": "./images/logos/BrandName.jpg",
      "live": "https://www.motorcyclespecs.co.za/bikes/logo.jpg"
    },
    "models": [
      {
        "brand": "Brand Name",
        "name": "Model Name",
        "url": "https://www.motorcyclespecs.co.za/model/BrandName/ModelName.htm",
        "productionYear": "2024",
        "images": {
          "local": [
            "./images/local/BrandName/ModelName/1.jpg",
            "./images/local/BrandName/ModelName/2.jpg"
          ],
          "live": [
            "https://www.motorcyclespecs.co.za/Gallery/image1.jpg",
            "https://www.motorcyclespecs.co.za/Gallery/image2.jpg"
          ]
        },
        "specs": {
          "make_model": "Brand Name Model Name",
          "year": "2024",
          "engine": "Engine description",
          "capacity": "1000 cc",
          "bore_x_stroke": "100 x 80 mm",
          "compression_ratio": "12:1",
          "cooling_system": "Liquid cooled",
          "fuel_system": "Fuel injection",
          "induction": "Electronic",
          "ignition": "Digital",
          "starting": "Electric",
          "max_power": "100 kW / 134 hp @ 10000 rpm",
          "max_torque": "100 Nm @ 8000 rpm",
          "transmission": "6 Speed",
          "final_drive": "Chain",
          "front_suspension": "Telescopic fork",
          "rear_suspension": "Monoshock",
          "front_brakes": "Dual disc",
          "rear_brakes": "Single disc",
          "front_tyre": "120/70 ZR17",
          "rear_tyre": "180/55 ZR17",
          "wet_weight": "200 kg / 441 lbs",
          "fuel_capacity": "20 Litres / 5.3 US gal"
        }
      }
    ]
  }
]
```

### Field Descriptions

#### Brand Object
- `name`: Brand name (string)
- `url`: Brand page URL (string)
- `totalPages`: Total number of pages for this brand (number)
- `pageLinks`: Array of page link objects with `pageNumber` and `url`
- `htmlDescription`: HTML content of brand description (string)
- `logo`: Logo object with `local` (relative path) and `live` (original URL) paths
- `models`: Array of model objects

#### Model Object
- `brand`: Brand name (string)
- `name`: Model name (string)
- `url`: Model page URL (string)
- `productionYear`: Production year (string, may be empty)
- `images`: Images object with:
  - `local`: Array of relative paths to downloaded images
  - `live`: Array of original image URLs
- `specs`: Object containing technical specifications (keys are slugified spec names)

#### Specs Object
The `specs` object contains various technical specifications with keys that are slugified versions of the original spec names. Common keys include:
- `make_model`: Make and model combined
- `year`: Production year
- `engine`: Engine description
- `capacity`: Engine capacity
- `bore_x_stroke`: Bore and stroke measurements
- `compression_ratio`: Compression ratio
- `cooling_system`: Cooling system type
- `fuel_system`: Fuel system type
- `max_power`: Maximum power output
- `max_torque`: Maximum torque
- `transmission`: Transmission type
- `front_suspension`: Front suspension type
- `rear_suspension`: Rear suspension type
- `front_brakes`: Front brake type
- `rear_brakes`: Rear brake type
- `front_tyre` / `front_tire`: Front tire specification
- `rear_tyre` / `rear_tire`: Rear tire specification
- `wet_weight`: Wet weight
- `fuel_capacity`: Fuel tank capacity

*Note: Spec keys may vary depending on the model. Keys are automatically slugified from the original spec names.*

## 🛠️ Technical Details

### Encoding Handling
The scraper handles various character encodings:
- Windows-1252 (CP1252) - primary encoding
- ISO-8859-1 - fallback
- UTF-8 - last resort

### Image Handling
- Images are downloaded to `images/local/{BrandName}/{ModelName}/`
- Brand logos are saved to `images/logos/`
- Images returning 404 errors are automatically skipped
- Existing images are not re-downloaded

### Error Handling
- 404 images are skipped and not added to the list
- Failed downloads are logged but don't stop the process
- Encoding errors are handled gracefully with fallback options

## 📝 Notes

- The scraper respects the website's structure and handles pagination automatically
- Duplicate models are prevented using URL normalization
- File names are sanitized to be filesystem-safe
- The scraper can be interrupted and resumed (existing files are skipped)

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## 📄 License

ISC

## ⚠️ Disclaimer

This scraper is for educational purposes. Please respect the website's terms of service and robots.txt. Use responsibly and consider the server load when running the scraper.

