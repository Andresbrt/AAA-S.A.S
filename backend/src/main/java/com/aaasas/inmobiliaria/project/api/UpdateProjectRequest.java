package com.aaasas.inmobiliaria.project.api;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record UpdateProjectRequest(
    String name,
    String shortDescription,
    String longDescription,
    String status,
    BigDecimal minPrice,
    BigDecimal maxPrice,
    LocalDate estimatedDelivery,
    String address,
    BigDecimal latitude,
    BigDecimal longitude,
    String mapUrl,
    UUID cityId,
    UUID neighborhoodId,
    String metaTitle,
    String metaDescription,
    List<UUID> amenityIds,
    List<String> tags,
    Boolean featured,
    Boolean published,

    // Financing Calculator
    Boolean hasFinancingCalculator,
    @DecimalMin("0.0") BigDecimal reservationAmount,
    @DecimalMin("0.0") @DecimalMax("100.0") BigDecimal downPaymentPercentage,
    @Min(0) Integer interestFreeMonths,
    @Min(0) Integer interestMonths,
    @DecimalMin("0.0") BigDecimal monthlyInterestRate,

    // Per-project customizable content
    @jakarta.validation.constraints.Size(max = 50) String priceUnit,
    @jakarta.validation.constraints.Size(max = 150) String seaDistanceLabel,
    Boolean beachfront,
    @jakarta.validation.constraints.Size(max = 150) String virtualRoomTitle,
    @jakarta.validation.constraints.Size(max = 500) String virtualRoomSubtitle,
    @jakarta.validation.constraints.Size(max = 200) String virtualRoomBanner,
    List<@jakarta.validation.Valid ProjectFaqItem> faqs
) {
    // Backwards-compatible constructor for 19 arguments
    public UpdateProjectRequest(
        String name, String shortDescription, String longDescription,
        String status, BigDecimal minPrice, BigDecimal maxPrice,
        LocalDate estimatedDelivery, String address, BigDecimal latitude,
        BigDecimal longitude, String mapUrl, UUID cityId, UUID neighborhoodId,
        String metaTitle, String metaDescription, List<UUID> amenityIds,
        List<String> tags, Boolean featured, Boolean published
    ) {
        this(name, shortDescription, longDescription, status, minPrice, maxPrice,
             estimatedDelivery, address, latitude, longitude, mapUrl, cityId, neighborhoodId,
             metaTitle, metaDescription, amenityIds, tags, featured, published,
             null, null, null, null, null, null,
             null, null, null, null, null, null, null);
    }

    // Backwards-compatible constructor for 25 arguments
    public UpdateProjectRequest(
        String name, String shortDescription, String longDescription,
        String status, BigDecimal minPrice, BigDecimal maxPrice,
        LocalDate estimatedDelivery, String address, BigDecimal latitude,
        BigDecimal longitude, String mapUrl, UUID cityId, UUID neighborhoodId,
        String metaTitle, String metaDescription, List<UUID> amenityIds,
        List<String> tags, Boolean featured, Boolean published,
        Boolean hasFinancingCalculator, BigDecimal reservationAmount,
        BigDecimal downPaymentPercentage, Integer interestFreeMonths,
        Integer interestMonths, BigDecimal monthlyInterestRate
    ) {
        this(name, shortDescription, longDescription, status, minPrice, maxPrice,
             estimatedDelivery, address, latitude, longitude, mapUrl, cityId, neighborhoodId,
             metaTitle, metaDescription, amenityIds, tags, featured, published,
             hasFinancingCalculator, reservationAmount, downPaymentPercentage,
             interestFreeMonths, interestMonths, monthlyInterestRate,
             null, null, null, null, null, null, null);
    }
}
