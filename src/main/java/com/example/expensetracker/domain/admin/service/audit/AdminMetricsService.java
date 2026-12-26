package com.example.expensetracker.domain.admin.service.audit;

import java.util.List;

import com.example.expensetracker.domain.admin.dto.ops.AdminSummaryMetricsDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminVolumeTrendDto;



/**
 * Service for computing, caching, and serving administrative platform metrics.
 *
 * @author Yogeshwaran
 */
public interface AdminMetricsService {

    AdminSummaryMetricsDto getSummaryMetrics();

    List<AdminVolumeTrendDto> getVolumeTrends(int days);

    void refreshMetrics();
}
