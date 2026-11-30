const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();
const reports=[];
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());


// Home endpoint
app.get("/", (req, res) => {
    res.json({
        message: "Signal Zero API is running!",
        status: "active"
    });
});

// Health endpoint
app.get("/api/health", (req, res) => {
    res.json({
        project: "Signal Zero",
        server: "online",
        status: "healthy"
    });
});

// Submit a risk report
app.post("/api/reports", (req, res) => {

    const {
        category,
        description,
        latitude,
        longitude
    } = req.body || {};

    // Validate required fields
    if (
        !category ||
        !description ||
        latitude === undefined ||
        longitude === undefined
    ) {
        return res.status(400).json({
            error: "All report fields are required"
        });
    }

    const lat = Number(latitude);
    const lng = Number(longitude);

    if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
    ) {
        return res.status(400).json({
            error: "Invalid latitude or longitude"
        });
    }

    const report = {
        id: reports.length + 1,
        category,
        description,
        latitude: lat,
        longitude: lng,
        submittedAt: new Date().toISOString(),
        status: "pending_review"
    };

    reports.push(report);

    res.status(201).json({
        message: "Report submitted successfully",
        report: report
    });
});

// Get all submitted reports
app.get("/api/reports", (req, res) => {
    res.json({
        total: reports.length,
        reports: reports
    });
});

// Handle unknown routes
app.use((req, res) => {
    res.status(404).json({
        error: "Route not found"
    });
});

// Start server
app.listen(PORT,"0.0.0.0",() =>{
    console.log(`Signal Zero server running on port ${PORT}`);
});



