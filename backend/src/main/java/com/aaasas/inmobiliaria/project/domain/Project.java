package com.aaasas.inmobiliaria.project.domain;

import com.aaasas.inmobiliaria.location.domain.City;
import com.aaasas.inmobiliaria.location.domain.Neighborhood;
import com.aaasas.inmobiliaria.shared.audit.AuditableEntity;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.List;
import java.util.ArrayList;
import org.hibernate.envers.Audited;

@Entity
@Table(name = "projects")
@Audited
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class Project extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, length = 200)
    private String name;

    @Column(nullable = false, unique = true, length = 250)
    private String slug;

    @Column(name = "short_description", length = 500)
    private String shortDescription;

    @Column(name = "long_description", columnDefinition = "TEXT")
    private String longDescription;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    @Builder.Default
    private ProjectStatus status = ProjectStatus.BORRADOR;

    @Column(name = "min_price", precision = 15, scale = 2)
    private BigDecimal minPrice;

    @Column(name = "max_price", precision = 15, scale = 2)
    private BigDecimal maxPrice;

    @Column(name = "price_unit", length = 50)
    private String priceUnit;

    @Column(name = "sea_distance_label", length = 150)
    private String seaDistanceLabel;

    @Column(name = "is_beachfront", nullable = false)
    @Builder.Default
    private boolean beachfront = false;

    @Column(name = "virtual_room_title", length = 150)
    private String virtualRoomTitle;

    @Column(name = "virtual_room_subtitle", length = 500)
    private String virtualRoomSubtitle;

    @Column(name = "virtual_room_banner", length = 200)
    private String virtualRoomBanner;

    @Column(name = "faqs_json", columnDefinition = "TEXT")
    private String faqsJson;

    @Column(name = "estimated_delivery")
    private LocalDate estimatedDelivery;

    @Column(length = 500)
    private String address;

    @Column(precision = 10, scale = 8)
    private BigDecimal latitude;

    @Column(precision = 11, scale = 8)
    private BigDecimal longitude;

    @Column(name = "map_url", columnDefinition = "TEXT")
    private String mapUrl;

    @Column(name = "is_featured", nullable = false)
    @Builder.Default
    private boolean featured = false;

    @Column(name = "is_published", nullable = false)
    @Builder.Default
    private boolean published = false;

    @Column(name = "meta_title", length = 200)
    private String metaTitle;

    @Column(name = "meta_description", length = 500)
    private String metaDescription;

    @Column(name = "has_financing_calculator", nullable = false)
    @Builder.Default
    private boolean hasFinancingCalculator = false;

    @Column(name = "reservation_amount", precision = 15, scale = 2, nullable = false)
    @Builder.Default
    private BigDecimal reservationAmount = new BigDecimal("1000000.00");

    @Column(name = "down_payment_percentage", precision = 5, scale = 2, nullable = false)
    @Builder.Default
    private BigDecimal downPaymentPercentage = new BigDecimal("20.00");

    @Column(name = "interest_free_months", nullable = false)
    @Builder.Default
    private Integer interestFreeMonths = 12;

    @Column(name = "interest_months", nullable = false)
    @Builder.Default
    private Integer interestMonths = 24;

    @Column(name = "monthly_interest_rate", precision = 5, scale = 2, nullable = false)
    @Builder.Default
    private BigDecimal monthlyInterestRate = new BigDecimal("1.00");

    public boolean hasFinancingCalculator() {
        return this.hasFinancingCalculator;
    }

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "city_id")
    @org.hibernate.envers.Audited(targetAuditMode = org.hibernate.envers.RelationTargetAuditMode.NOT_AUDITED)
    private City city;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "neighborhood_id")
    @org.hibernate.envers.Audited(targetAuditMode = org.hibernate.envers.RelationTargetAuditMode.NOT_AUDITED)
    private Neighborhood neighborhood;

    @Column(name = "deleted_at")
    private LocalDateTime deletedAt;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
        name = "project_amenities",
        joinColumns = @JoinColumn(name = "project_id"),
        inverseJoinColumns = @JoinColumn(name = "amenity_id")
    )
    @org.hibernate.envers.NotAudited
    @Builder.Default
    private Set<Amenity> amenities = new HashSet<>();

    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "project_tags", joinColumns = @JoinColumn(name = "project_id"))
    @Column(name = "tag")
    @org.hibernate.envers.NotAudited
    @Builder.Default
    private List<String> tags = new ArrayList<>();

    @OneToMany(fetch = FetchType.LAZY)
    @JoinColumn(name = "entity_id", referencedColumnName = "id", insertable = false, updatable = false)
    @org.hibernate.annotations.SQLRestriction("entity_type = 'PROJECT'")
    @org.hibernate.envers.NotAudited
    @Builder.Default
    private List<com.aaasas.inmobiliaria.media.domain.MediaFile> mediaFiles = new ArrayList<>();
}
