package com.example.survival.repository;

import com.example.survival.entity.SaveGame;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface SaveGameRepository extends JpaRepository<SaveGame, Long> {

    Optional<SaveGame> findByUserIdAndSlot(Long userId, Integer slot);

    List<SaveGame> findByUserIdOrderBySlotAsc(Long userId);

    void deleteByUserIdAndSlot(Long userId, Integer slot);

    void deleteByUserId(Long userId);
}
