#!/usr/bin/env python3
"""
Web UI launcher for the Product Scraper.
Run this script to start the Flask web interface.
"""
import sys
import os
from pathlib import Path

# Add project root to Python path
project_root = Path(__file__).resolve().parent
sys.path.insert(0, str(project_root))

if __name__ == "__main__":
    os.environ["FLASK_APP"] = "web.app"
    os.environ["FLASK_ENV"] = "development"
    
    from web.app import app
    
    print("🚀 Starting Product Scraper Web UI...")
    print("📍 Open http://localhost:5000 in your browser")
    print("🛑 Press Ctrl+C to stop")
    
    app.run(debug=True, host="0.0.0.0", port=5000, use_reloader=False)
