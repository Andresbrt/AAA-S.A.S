package com.aaasas.inmobiliaria.company.application;

import com.aaasas.inmobiliaria.company.api.*;
import com.aaasas.inmobiliaria.company.domain.CompanyAboutGalleryItem;
import com.aaasas.inmobiliaria.company.domain.CompanyInfo;
import com.aaasas.inmobiliaria.company.infrastructure.CompanyAboutGalleryRepository;
import com.aaasas.inmobiliaria.company.infrastructure.CompanyInfoRepository;
import com.aaasas.inmobiliaria.company.infrastructure.TeamMemberRepository;
import com.aaasas.inmobiliaria.media.domain.EntityType;
import com.aaasas.inmobiliaria.media.domain.MediaFile;
import com.aaasas.inmobiliaria.media.domain.MediaType;
import com.aaasas.inmobiliaria.media.infrastructure.MediaFileRepository;
import com.aaasas.inmobiliaria.shared.exception.BusinessRuleException;
import com.aaasas.inmobiliaria.shared.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CompanyService {

    private final CompanyInfoRepository companyInfoRepository;
    private final TeamMemberRepository teamMemberRepository;
    private final CompanyAboutGalleryRepository aboutGalleryRepository;
    private final MediaFileRepository mediaFileRepository;

    @Transactional(readOnly = true)
    @Cacheable("companyPublic")
    public CompanyPublicResponse getPublicInfo() {
        CompanyInfo info = companyInfoRepository.findAll().stream().findFirst()
            .orElseThrow(() -> new ResourceNotFoundException("CompanyInfo", "id", "singleton"));

        CompanyInfoResponse companyDto = new CompanyInfoResponse(
            info.getId(), info.getName(), info.getAboutUs(), info.getMission(), info.getVision(),
            info.getContactEmail(), info.getContactPhone(), info.getContactAddress(), info.getLogoUrl(),
            info.getWhatsappNumber(), info.getWhatsappMessage(),
            info.getInstagramUrl(), info.getFacebookUrl(), info.getYoutubeUrl(),
            info.getHeroVideoUrl(), info.getHeroTitle(), info.getHeroSubtitle(),
            info.getMetaTitle(), info.getMetaDescription(), info.getMetaKeywords()
        );

        List<TeamMemberResponse> teamDtos = teamMemberRepository.findByActiveTrueAndDeletedAtIsNullOrderByDisplayOrderAsc()
            .stream()
            .map(m -> new TeamMemberResponse(m.getId(), m.getFullName(), m.getPosition(), m.getBio(), m.getPhotoUrl(), m.getDisplayOrder()))
            .toList();

        List<AboutGalleryItemResponse> galleryDtos = loadAboutGallery(info.getId());

        return new CompanyPublicResponse(companyDto, teamDtos, galleryDtos);
    }

    @Transactional(readOnly = true)
    public List<AboutGalleryItemResponse> getAboutGallery(UUID companyId) {
        if (!companyInfoRepository.existsById(companyId)) {
            throw new ResourceNotFoundException("CompanyInfo", "id", companyId);
        }
        return loadAboutGallery(companyId);
    }

    @Transactional
    @CacheEvict(value = "companyPublic", allEntries = true)
    public List<AboutGalleryItemResponse> updateAboutGallery(UUID companyId, UpdateAboutGalleryRequest request) {
        if (!companyInfoRepository.existsById(companyId)) {
            throw new ResourceNotFoundException("CompanyInfo", "id", companyId);
        }

        List<UpdateAboutGalleryRequest.AboutGalleryItemInput> inputs =
            request.items() != null ? request.items() : List.of();

        Set<UUID> seen = new HashSet<>();
        for (UpdateAboutGalleryRequest.AboutGalleryItemInput input : inputs) {
            if (!seen.add(input.mediaFileId())) {
                throw new BusinessRuleException("No se permiten imágenes duplicadas en la galería de Quiénes Somos.");
            }
        }

        Map<UUID, MediaFile> mediaById = mediaFileRepository.findAllById(seen).stream()
            .collect(Collectors.toMap(MediaFile::getId, Function.identity()));

        for (UpdateAboutGalleryRequest.AboutGalleryItemInput input : inputs) {
            MediaFile mf = mediaById.get(input.mediaFileId());
            if (mf == null) {
                throw new BusinessRuleException("Archivo no encontrado: " + input.mediaFileId());
            }
            if (mf.getEntityType() != EntityType.COMPANY
                    || !companyId.equals(mf.getEntityId())
                    || mf.getMediaType() != MediaType.GALLERY_IMAGE) {
                throw new BusinessRuleException("El archivo no pertenece a la galería corporativa de esta empresa.");
            }
            if (mf.getContentType() == null || !mf.getContentType().toLowerCase(Locale.ROOT).startsWith("image/")) {
                throw new BusinessRuleException("Solo se permiten archivos de imagen en la galería de Quiénes Somos.");
            }
        }

        aboutGalleryRepository.deleteByCompanyId(companyId);
        aboutGalleryRepository.flush();

        List<CompanyAboutGalleryItem> entities = new ArrayList<>(inputs.size());
        for (int i = 0; i < inputs.size(); i++) {
            UpdateAboutGalleryRequest.AboutGalleryItemInput input = inputs.get(i);
            String cleanAlt = input.altText() != null ? input.altText().trim() : "";
            entities.add(CompanyAboutGalleryItem.builder()
                .companyId(companyId)
                .mediaFileId(input.mediaFileId())
                .altText(cleanAlt.isEmpty() ? null : cleanAlt)
                .displayOrder(i)
                .build());
        }
        aboutGalleryRepository.saveAll(entities);

        return loadAboutGallery(companyId);
    }

    private List<AboutGalleryItemResponse> loadAboutGallery(UUID companyId) {
        List<CompanyAboutGalleryItem> items = aboutGalleryRepository.findByCompanyIdOrderByDisplayOrderAsc(companyId);
        if (items.isEmpty()) {
            return List.of();
        }
        List<UUID> mediaIds = items.stream().map(CompanyAboutGalleryItem::getMediaFileId).toList();
        Map<UUID, MediaFile> mediaById = mediaFileRepository.findAllById(mediaIds).stream()
            .collect(Collectors.toMap(MediaFile::getId, Function.identity()));

        List<AboutGalleryItemResponse> result = new ArrayList<>(items.size());
        for (CompanyAboutGalleryItem item : items) {
            MediaFile mf = mediaById.get(item.getMediaFileId());
            if (mf == null) continue;
            result.add(new AboutGalleryItemResponse(
                item.getId(),
                item.getMediaFileId(),
                mf.getUrl(),
                mf.getOriginalName(),
                item.getAltText(),
                item.getDisplayOrder()
            ));
        }
        return result;
    }

    @Transactional
    @CacheEvict(value = "companyPublic", allEntries = true)
    public CompanyInfoResponse updateCompanyInfo(UUID id, CompanyInfoResponse request) {
        CompanyInfo info = companyInfoRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("CompanyInfo", "id", id));

        if (request.name() != null) info.setName(request.name());
        if (request.aboutUs() != null) info.setAboutUs(request.aboutUs());
        if (request.mission() != null) info.setMission(request.mission());
        if (request.vision() != null) info.setVision(request.vision());
        if (request.contactEmail() != null) info.setContactEmail(request.contactEmail());
        if (request.contactPhone() != null) info.setContactPhone(request.contactPhone());
        if (request.contactAddress() != null) info.setContactAddress(request.contactAddress());

        if (request.whatsappNumber() != null) info.setWhatsappNumber(request.whatsappNumber());
        if (request.whatsappMessage() != null) info.setWhatsappMessage(request.whatsappMessage());
        if (request.instagramUrl() != null) info.setInstagramUrl(request.instagramUrl());
        if (request.facebookUrl() != null) info.setFacebookUrl(request.facebookUrl());
        if (request.youtubeUrl() != null) info.setYoutubeUrl(request.youtubeUrl());
        if (request.heroVideoUrl() != null) info.setHeroVideoUrl(request.heroVideoUrl());
        if (request.heroTitle() != null) info.setHeroTitle(request.heroTitle());
        if (request.heroSubtitle() != null) info.setHeroSubtitle(request.heroSubtitle());

        if (request.metaTitle() != null) info.setMetaTitle(request.metaTitle());
        if (request.metaDescription() != null) info.setMetaDescription(request.metaDescription());
        if (request.metaKeywords() != null) info.setMetaKeywords(request.metaKeywords());

        CompanyInfo saved = companyInfoRepository.save(info);
        return new CompanyInfoResponse(saved.getId(), saved.getName(), saved.getAboutUs(),
            saved.getMission(), saved.getVision(), saved.getContactEmail(),
            saved.getContactPhone(), saved.getContactAddress(), saved.getLogoUrl(),
            saved.getWhatsappNumber(), saved.getWhatsappMessage(),
            saved.getInstagramUrl(), saved.getFacebookUrl(), saved.getYoutubeUrl(),
            saved.getHeroVideoUrl(), saved.getHeroTitle(), saved.getHeroSubtitle(),
            saved.getMetaTitle(), saved.getMetaDescription(), saved.getMetaKeywords());
    }
}
