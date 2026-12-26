package com.example.expensetracker.domain.admin.service.ops;

import com.example.expensetracker.domain.admin.dto.ops.AdminBroadcastRequest;
import com.example.expensetracker.domain.admin.dto.ops.AdminBroadcastResultDto;
import com.example.expensetracker.domain.user.model.User;


/**
 * Service for administrative broadcast announcements across web and push notification surfaces.
 *
 * @author Yogeshwaran
 */
public interface AdminNotificationBroadcastService {

    AdminBroadcastResultDto broadcastAnnouncement(AdminBroadcastRequest request,
                                                  User actor,
                                                  String ipAddress,
                                                  String userAgent);
}
