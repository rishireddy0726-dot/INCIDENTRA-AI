package com.aegis.aegis_backend.respository;

import com.aegis.aegis_backend.model.Log;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface LogRepository extends JpaRepository<Log, Long> {

    // Existing legacy queries
    List<Log> findByLevelIgnoreCase(String level);

    List<Log> findTop10ByApplicationOrderByTimestampDesc(String application);

    long countByApplication(String application);

    long countByApplicationAndLevelIn(
            String application, List<String> levels);

    long countByApplicationAndLevelInAndTimestampAfter(
            String application, List<String> levels, LocalDateTime timestamp);

    List<Log> findByApplicationOrderByTimestampDesc(String application);

    // Workspace-scoped queries
    Page<Log> findByApplicationEntity_Workspace_Id(
            Long workspaceId, Pageable pageable);

    List<Log> findByApplicationEntity_Workspace_IdOrderByTimestampDesc(
            Long workspaceId);

    Optional<Log> findByIdAndApplicationEntity_Workspace_Id(
            Long id, Long workspaceId);

    List<Log> findByApplicationEntity_Workspace_IdAndLevelIgnoreCase(
            Long workspaceId, String level);

    long countByApplicationEntity_Workspace_Id(Long workspaceId);

    long countByApplicationEntity_Workspace_IdAndLevelIn(
            Long workspaceId, List<String> levels);

    long countByApplicationEntity_Id(Long applicationId);

    long countByApplicationEntity_IdAndLevelInAndTimestampAfter(
            Long applicationId,
            List<String> levels,
            LocalDateTime timestamp);

    List<Log> findByApplicationEntity_IdOrderByTimestampDesc(
            Long applicationId);
}
