package com.aaasas.inmobiliaria.company.infrastructure;

import com.aaasas.inmobiliaria.company.domain.CompanyAboutGalleryItem;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface CompanyAboutGalleryRepository extends JpaRepository<CompanyAboutGalleryItem, UUID> {
    List<CompanyAboutGalleryItem> findByCompanyIdOrderByDisplayOrderAsc(UUID companyId);
    void deleteByCompanyId(UUID companyId);
}
