# BookDine: Technical Project Report

_Print-oriented review copy. Final DOCX and PDF pagination is handled in the PDF export._

Author(s): [MISSING: author name(s)]
ID: [MISSING: student or project ID]
Institution: [MISSING: institution name]
Supervisor: [MISSING: supervisor name]
Date: 7 December 2026

# Abstract

Restaurants often manage table reservations through phone calls, messages, and manual records, which can make availability checks and booking updates difficult. BookDine is described as a multi-tenant web application intended to centralize customer reservations and restaurant operations. This report documents its stated objectives, user roles, functional requirements, technology stack, data model, input and output design, and planned tests. The supplied design names React, Node.js and Express, Supabase PostgreSQL and Auth, Upstash Redis, Twilio Verify, and Razorpay. Customers use a public reservation interface; restaurant owners and staff manage restaurant details, tables, reservations, and subscriptions through role-based access. The design specifies availability checks, table assignment, phone verification, and reservation-conflict prevention. [MISSING: describe the implementation method and completed evaluation.] No executed test results or measured outcomes were supplied, so effectiveness, reliability, security, and objective completion cannot be confirmed. BookDine aims to reduce manual reservation work; evidence from implementation and testing is needed before reporting achieved results.

# Table of Contents

1 Introduction
2 Methodology and System Design
3 Results and Testing
4 Discussion and Future Work
5 Conclusion
6 References
7 Appendices
The accompanying PDF contains the page-numbered contents for print.

# List of Figures

Figure 2.1: BookDine user roles
Figure 2.2: System flow chart
Figure 2.3: Entity relationship diagram
Figure 2.4: Use case diagram
Figure 2.5: Sequence diagram for platform management
Figure 2.6: Restaurant management sequence
Figure 2.7: User and staff management sequence
Figure 2.8: Table and availability management sequence
Figure 2.9: Reservation management sequence
Figure 2.10: Subscription management sequence
Figure 2.11: Payment management sequence
Figure 2.12: Activity diagram
Figure 2.13: Class diagram
Figure 2.14: Home screen
Figure 2.15: Subscription plans page
Figure 2.16: Restaurant registration page
Figure 2.17: Restaurant login page
Figure 2.18: Restaurant dashboard
Figure 2.19: Reservation management page
Figure 2.20: Create reservation form
Figure 2.21: Table management page
Figure 2.22: Add table form
Figure 2.23: Staff management page
Figure 2.24: Add staff form
Figure 2.25: Restaurant settings page
Figure 2.26: Analytics and reports page
Figure 2.27: Restaurant subscription page
Figure 2.28: Notification panel
Figure 2.29: Restaurant audit logs
Figure 2.30: Customer table booking page
Figure 2.31: Reservation confirmation page
Figure 2.32: Manage reservation page
Figure 2.33: Reservation validation message
Figure 2.34: Super Admin login page
Figure 2.35: Super Admin dashboard
Figure 2.36: Super Admin notification panel
Figure 2.37: Restaurant management page
Figure 2.38: User management page
Figure 2.39: Platform reservation management
Figure 2.40: Platform activity page
Figure 2.41: Platform audit page
Figure 2.42: Platform subscription management
Figure 2.43: Billing management page
Figure 2.44: Subscription plan management page
[MISSING: Confirm that every listed image has a descriptive caption and is readable.]
[MISSING: Replace screenshot originals with versions sufficient for 300 dpi at final print size, or approve lower resolution.]

# List of Tables

Table 2.1: Technology stack
Table 2.2: Minimum server hardware requirements
Table 2.3: Minimum client hardware requirements
Table 2.4: Minimum server software requirements
Table 2.5: Minimum client software requirements
Table 2.6: Data dictionary for tenants
Table 2.7: Data dictionary for users
Table 2.8: Data dictionary for tenant tables
Table 2.9: Data dictionary for subscription plans
Table 2.10: Data dictionary for subscriptions
Table 2.11: Data dictionary for reservations
Table 2.12: Data dictionary for payments
Table 2.13: Data dictionary for audit logs
Table 2.14: Test case format
Table 2.15: Testing types and examples
Table 2.16: Test case TC-001: valid user login
Table 2.17: Test case TC-002: invalid user login
Table 2.18: Test case TC-003: automatic table assignment
Table 2.19: Test case TC-004: prevention of overlapping reservations

# Terminology

Tenant: a restaurant or cafe account using the shared BookDine platform.
Reservation: a customer's request to reserve a restaurant table.
Restaurant user: an authorized Super Admin, Owner, Manager, or Staff account.
Customer: a user of the public reservation interface.
[MISSING: Confirm these definitions against the institution's preferred terminology.]

# 1 Introduction


## 1.1 Project Profile

Project Title : BookDine - Cafe and Restaurant Table Reservation and Management System
Project Type : Full -Stack Web-Based Application
Project Description :
BookDine is a web-based, multi-tenant Software as a Service (SaaS) platform developed to simplify restaurant table reservations and centralize restaurant management activities. The system provides customers with an online interface to check table availability and make reservations conveniently. It also provides restaurant owners and authorized staff with a centralized dashboard to manage reservations, tables, restaurant timings, staff and daily operations.
Traditional restaurant reservation processes often rely on phone calls, messages and manual registers. These methods can create difficulties in tracking table availability, managing overlapping reservations, coordinating staff activities and maintaining accurate booking records.
BookDine addresses these challenges through an integrated online reservation system and restaurant management dashboard. It checks table availability based on reservation date, time, guest count, restaurant operating hours and existing bookings. The system also supports automatic table assignment, OTP-based customer phone verification, reservation management and notifications to improve the booking process and restaurant operations.
The platform follows a multi-tenant SaaS architecture in which multiple restaurants can use the same application while managing their respective information and operations independently. It provides role-based access for the Super Admin, Restaurant Owner, Manager and Staff, while customers can make reservations through a public booking interface without requiring an internal restaurant account.
Additionally, BookDine
incorporates subscription plans and payment management to support its SaaS business model. The platform uses modern web technologies and secure authentication mechanisms to provide a centralized and structured restaurant management solution.
Main Users:
Super Admin: Manages restaurant accounts, subscriptions, platform activities and overall system administration.
Restaurant Owner: Manages restaurant profiles, settings, tables, staff accounts and subscriptions.
Restaurant Manager: Handles reservations, table allocation and daily restaurant operations.
Restaurant Staff: Manages daily reservations, verifies customer arrival and updates table status.
Customer: Uses the public booking interface to check availability, make reservations and receive booking confirmations.
Technology Used:
Table 2.1 presents technology stack.
*Table 2.1: Technology stack*

| Component | Technology |
| --- | --- |
| Frontend | React.js [1] |
| Backend | Node.js [3] and Express.js [4] |
| Database | Supabase PostgreSQL [5], [6] |
| Authentication | Supabase Auth [6] |
| Temporary Data and Rate Limiting | Upstash Redis [7] |
| OTP Verification | Twilio Verify [8] |
| Payment Integration | Razorpay [9] |

Application Type: Multi-Tenant SaaS-Based Cafe and Restaurant Table Reservation and Management Web Application.

## 1.2 Project Objectives

The main objectives of the BookDine project are:
Centralized Reservation Management: To provide a centralized platform for managing restaurant table reservation, customer booking details and reservation status.
Online Table Booking: To allow customers to view available time lots and reserve table through a public restaurant booking page.
Real-Time Availability Checking: To check table availability based on reservation date, time, guest count, restaurant timing and existing reservations.
Automatic Table Assignment: To automatically assign the smallest suitable available table according to the number of guests.
Prevention of Double Booking: To prevent overlapping reservations and conflicting table allocations through proper availability validation and reservation management.
Customer Verification: To provide OTP-based phone number verification before confirming online reservations, helping validate customer contact details.
Reservation Management: To allow customers to view, update and cancel their reservations through a secure management process.
Restaurant and Staff Management: To enable restaurant owners to manage restaurant profiles, business hours, tables, staff accounts and operational settings while providing appropriate permissions to managers and staff.
Business Monitoring: To provide notifications, analytics and audit records to help restaurant owners monitor reservation activities and restaurant operations.
Subscription Management: To support different subscription plans, feature limits and payment processing for restaurant businesses.
Data Security: To protect restaurant information through authentication, role-based authorization and tenant-level data isolation.

## 1.3 Scope

The scope of BookDine covers online table reservations and restaurant management activities for multiple cafes and restaurants through a shared web-based platform.
The system provides customers with a public booking interface to check table availability, verify their phone numbers through OTP and make reservations. Restaurant owners can manage their restaurant profiles, tables, business hours, staff accounts and subscriptions. Managers and staff can handle daily reservations, table allocation, customer verification and table status updates according to their assigned permissions.
The platform also provides a Super Admin interface to manage restaurant accounts, subscription plans, payments and overall platform activities.
Through its multi-tenant architecture, BookDine allows multiple restaurants to operate independently while maintaining separation of their respective data. The system aims to reduce manual reservation work, prevent booking conflicts, improve table utilization and simplify restaurant operations.

# 2 Methodology and System Design

[MISSING: Describe the analysis, design, implementation steps, tools and versions, and repeatable evaluation method used to produce the system.]
The existing reservation system used by many cafes and restaurants relies mainly on manual processes to manage table bookings and customer information. Customers generally contact restaurants through phone calls or messages to reserve tables. Restaurant staff check table availability, assign tables and maintain reservation records manually. These activities can become difficult to manage, particularly when handling multiple reservations and changes.
The existing system has the following characteristics:
Manual Reservation: Customers contact the restaurant through phone calls or messages to reserve tables.
Manual Availability Checking: Restaurant staff check available tables using registers or other manual records.
Manual Table Assignment: Staff select and assign tables according to the number of customers.
Manual Record Keeping: Customer details and reservation information are maintained in registers or separate records.
Manual Confirmation: Customers receive booking confirmation through phone calls or messages.
Reservation Updates: Changes and cancellations are handled manually by restaurant staff.
Separate Management Activities: Table management, staff coordination and reservation records are maintained separately.
Limitations of the Existing System
The existing manual approach can make reservation management time-consuming and difficult. Since availability checking, table assignment and record keeping depend on staff, errors and coordination problems may occur. The main limitations are:
Time-Consuming Availability Checking: Checking table availability takes additional time.
Duplicate Reservations: Overlapping and duplicate bookings may occur.
Table Assignment Problems: Manual table assignment can lead to coordination problems.
Difficult Record Management: Maintaining customer and reservation records is difficult.
Manual Communication: Booking confirmations and reservation updates require manual communication.
Lack of Centralized Monitoring: Restaurant owners may find it difficult to monitor all activities centrally.
Need for the New System
The existing manual reservation process can cause delays, booking conflicts and difficulties in managing restaurant activities. A centralized digital solution is therefore required to simplify table reservations, improve availability management and reduce manual work.
The proposed BookDine system is developed to overcome the limitations of the existing system through the following features:
I. Online Table Reservation: Customers can reserve restaurant tables through a public online booking page without contacting restaurant staff manually.
II. Real-Time Table Availability: The system checks table availability based on the selected date, time, number of guests, restaurant timings and existing reservations.
III. Automatic Table Assignment: The system automatically selects the smallest suitable available table according to the number of guests.
IV. OTP-Based Verification: Customer phone verification helps ensure that online reservations are made using a verified phone number.
V. Instant Booking Updates: The system generates reservation notifications and supports configured email confirmations to keep customers and restaurant staff informed.
VI. Centralized Dashboard: Restaurant owners, managers and staff can manage reservations, tables, restaurant timings and staff through a centralized dashboard.
VII. Reservation Management: Customers can securely view, update and cancel their reservations through a reservation management process.
VIII. Analytics and Reports: Restaurant owners can monitor restaurant activities and reservation performance through analytics and reports.
IX. Improved Data Security: Authentication, role-based authorization and tenant-level data isolation help protect restaurant information and restrict access according to user roles.
X. Subscription and Payment Management: The system supports subscription plans, feature limits and payment processing for restaurant businesses.
XI. Platform Administration: The Super Admin can centrally manage restaurants, users, subscription plans and platform-level activities.
The new system aims to reduce manual work, improve reservation accuracy, simplify restaurant operations and provide a convenient booking experience for customers. It also provides a centralized SaaS platform for restaurants to manage their reservation and business operations.

## 2.1 Hardware and Software Requirements

The following hardware and software requirements specify the minimum configuration recommended for developing, deploying and accessing the BookDine web application.
Minimum Hardware Requirements:
Server Configuration
Table 2.2 presents minimum server hardware requirements.
*Table 2.2: Minimum server hardware requirements*

| Component | Minimum Requirement |
| --- | --- |
| Processor | Intel Core i5 or equivalent |
| RAM | 16 GB |
| Storage | 512 GB |

Client Configuration
Table 2.3 presents minimum client hardware requirements.
*Table 2.3: Minimum client hardware requirements*

| Component | Minimum Requirement |
| --- | --- |
| Processor | Intel Core i3 or equivalent |
| RAM | 8 GB |
| Storage | 512 GB |

Minimum Software Requirements:
Server Configuration
Table 2.4 presents minimum server software requirements.
*Table 2.4: Minimum server software requirements*

| Component | Requirement |
| --- | --- |
| Operating System | Windows 10/11 or Linux |
| Backend Runtime | Node.js |
| Backend Framework | Express.js 4 |
| Frontend Framework | React.js 19 |
| Build Tool | Vite 6 |
| Programming Language | JavaScript (ES2026) |
| Database | PostgreSQL 17 (Supabase) |
| Authentication | Supabase Auth |
| Temporary Storage | Upstash Redis |
| Hosting / Cloud Platform | Vercel, Railway, Supabase |

Client Configuration
Table 2.5 presents minimum client software requirements.
*Table 2.5: Minimum client software requirements*

| Component | Requirement |
| --- | --- |
| Operating System | Windows 10 or higher |
| Web Browser | Google Chrome, Mozilla Firefox, Microsoft Edge or Safari |
| Internet Connectivity | Required to access the web application |


## 2.2 Function Specification

The function specification describes the main operations performed by the BookDine system and the responsibilities of each user role. The system provides separate functions for the Super Admin, Restaurant Owner, Manager, Staff and Customer. Each role has specific permissions to manage platform operations, restaurant settings, subscriptions, tables and reservations.
BookDine follows a multi-tenant architecture in which each restaurant manages its own operations, while the Super Admin manages the overall platform. Customers use the public restaurant booking interface and do not need a restaurant staff account.
Figure 2.1 shows the BookDine user roles.

![figure-2-1.png](BookDine_Report_Final_assets/figure-2-1.png)

*Figure 2.1: BookDine user roles*
A. Super Admin
The Super Admin is responsible for managing and controlling the overall BookDine platform. The main functions include:
Manage restaurant accounts.
Approve, activate or suspend restaurant accounts and subscriptions.
Manage subscription plans and pricing.
Manage subscription payments and billing information.
Handle customer support requests.
Manage notification and email templates.
View and maintain platform audit logs.
Manage platform settings.
Monitor platform-level activities and restaurant information.
B. Restaurant Owner
The Restaurant Owner has full access to manage the restaurant and its settings. The main functions include:
Manage restaurant profile and business information.
Configure restaurant business hours and operating settings.
Create, manage and deactivate staff accounts.
Add, update and manage restaurant tables.
Manage restaurant subscription plans and payments.
Configure restaurant settings.
View restaurant reservations and business activities.
Access analytics and reports.
Monitor restaurant operations through the centralized dashboard.
C. Manager Functions
The Manager handles daily restaurant operations and reservation management. The main functions include:
View and manage restaurant reservations.
View, edit and update reservation details.
Manage table allocations.
Update reservation statuses.
Check table availability.
Receive reservation and system notifications.
Coordinate staff operations.
Monitor daily reservation activities.
D. Staff
The Staff member handles table services and reservation-related activities. The main functions include:
View today's reservations.
View and manage reservation details.
Check real-time table availability.
Assign and reassign tables when required.
Update table status.
Verify customer arrival using the reservation OTP.
Receive reservation notifications.
Assist with customer arrival and table allocation.
E. Customer
The Customer uses the public booking interface to reserve and manage restaurant tables. Customers do not need to create a BookDine staff account or log in to the restaurant dashboard.
The main functions include:
Access the restaurant's public booking page.
View available reservation time slots.
Select reservation date, time and number of guests.
Enter name, phone number and email address.
Verify the phone number using OTP.
Confirm an online table reservation.
Receive booking confirmation and reservation details.
View reservation details through the secure reservation management process.
Update or cancel an existing reservation through the permitted management process.
F. General System Functions
The following functions support the overall operation, security and reliability of BookDine:
Authentication: Authenticate restaurant users through Supabase Auth.
Role-Based Authorization: Restrict access according to Super Admin, Owner, Manager and Staff roles.
Tenant-Level Data Isolation: Ensure each restaurant accesses only its authorized restaurant data.
Reservation Processing: Validate reservation details and process booking requests.
Availability Checking: Check restaurant timings, table capacity and existing reservations before confirming a booking.
Automatic Table Assignment: Select the smallest suitable available table for the requested guest count.
Reservation Conflict Prevention: Recheck availability before saving and use database safeguards to prevent overlapping reservations.
OTP Verification: Verify customer phone numbers during booking and support secure reservation management.
Notifications and Email: Generate reservation notifications and process configured email confirmations and updates.
Subscription Enforcement: Apply subscription plans, feature permissions and usage limits.
Payment Processing: Process subscription checkout and verify payment transactions through Razorpay.
Audit Logging: Maintain records of important platform and restaurant activities.
Input Validation: Validate required fields and reject invalid or incomplete information.
Database Operations: Store, update, retrieve and manage application records.

### 2.3 System Flow Chart

Figure 2.2 shows the system flow chart.

![figure-2-2.jpeg](BookDine_Report_Final_assets/figure-2-2.jpeg)

*Figure 2.2: System flow chart*

### System Flow Chart Explanation

Ovals mark the start and end of a route, rectangles show actions, diamonds show decisions, and arrows connect the steps and branches.
Customer booking route. The customer opens the restaurant booking page, selects a date, time, and guest count, and checks availability with the buffer time shown in the chart. If no suitable table is available, the customer chooses another date or time. If a table is available, the customer enters contact details, requests and enters an OTP, and retries if the OTP is invalid. A valid OTP leads to reservation confirmation, a booking confirmation message, and table assignment.
Restaurant user route. The user logs in or registers. Invalid credentials return to the login step. A valid account is routed by role: Super Admin, Owner, Manager, or Staff. The chart lists the main dashboard and management functions for each role. An unrecognized restaurant user is denied access; authorized users can log out to finish.
The chart therefore brings customer reservation steps and role-based restaurant administration into one view, while showing where the process retries, branches, or ends.

### 2.4 Entity Relationship Diagram

Figure 2.3 shows the entity relationship diagram.

![figure-2-3.jpeg](BookDine_Report_Final_assets/figure-2-3.jpeg)

*Figure 2.3: Entity relationship diagram*

### 2.5 UML Diagrams


### 2.5.1 Use Case Diagram

Figure 2.4 shows the use case diagram.

![figure-2-4.jpeg](BookDine_Report_Final_assets/figure-2-4.jpeg)

*Figure 2.4: Use case diagram*

### 2.5.2 Sequence Diagrams


### Manage Platform

Figure 2.5 shows the sequence diagram for platform management.

![figure-2-5.jpg](BookDine_Report_Final_assets/figure-2-5.jpg)

*Figure 2.5: Sequence diagram for platform management*

### Manage Restaurant

Figure 2.6 shows the restaurant management sequence.

![figure-2-6.jpeg](BookDine_Report_Final_assets/figure-2-6.jpeg)

*Figure 2.6: Restaurant management sequence*
Figure 2.7 shows the user and staff management sequence.

### Manage User & Staff

*Figure 2.7: User and staff management sequence*
Figure 2.8 shows the table and availability management sequence.

### Manage Tables & Availability

*Figure 2.8: Table and availability management sequence*
Figure 2.9 shows the reservation management sequence.

### Manage Reservations

*Figure 2.9: Reservation management sequence*

### Manage Subscriptions

Figure 2.10 shows the subscription management sequence.

![figure-2-10.jpg](BookDine_Report_Final_assets/figure-2-10.jpg)

*Figure 2.10: Subscription management sequence*

### Manage Payments

Figure 2.11 shows the payment management sequence.

![figure-2-11.jpg](BookDine_Report_Final_assets/figure-2-11.jpg)

*Figure 2.11: Payment management sequence*

### 2.5.3 Activity Diagram

Figure 2.12 shows the activity diagram.

![figure-2-12.jpg](BookDine_Report_Final_assets/figure-2-12.jpg)

*Figure 2.12: Activity diagram*
Activity Diagram Explanation. The activity diagram starts by separating a customer from a system user. The customer route proceeds through booking details, table availability, customer details, OTP verification, confirmation, and table assignment. When no suitable table is available, the customer selects another date or time; an invalid OTP returns to OTP entry.
The system-user route begins with login or registration. Invalid users return to that step. Valid users are classified by role and shown the actions recorded in the diagram: platform administration for the Super Admin, restaurant settings and operations for the Owner, reservations and staff tasks for the Manager, and reservation and table tasks for Staff. The role paths join at the completion point shown in the chart.

### 2.5.4 Class Diagram

Figure 2.13 shows the class diagram.

![figure-2-13.jpg](BookDine_Report_Final_assets/figure-2-13.jpg)

*Figure 2.13: Class diagram*

## 2.6 Data Dictionary

What Is a Data Dictionary?
A Data Dictionary is a document that describes the structure of a database. It provides detailed information about each database table and its fields, including:
Field Name: Name of the database column.
Data Type: Type of data stored, such as UUID, VARCHAR, INTEGER, or DATE.
Size: Storage size or maximum allowed length.
Constraints: Rules that control the data, such as PRIMARY KEY, FOREIGN KEY, NOT NULL, UNIQUE, and CHECK.
Description / Example: Purpose of the field and an example value.
In simple terms, a data dictionary explains what data the database stores, how it stores that data, and what rules the data must follow.
Why Is Data Dictionary Needed?
A data dictionary is important because it:
Documents the database structure: Explains every table and its columns.
Improves understanding: Helps developers, testers, and project evaluators understand the database.
Maintains consistency: Defines common data types, field names, and constraints.
Supports database development: Helps developers create and maintain database tables correctly.
Prevents data errors: Documents validation rules and relationships between tables.
Simplifies maintenance: Makes future updates and troubleshooting easier.
Supports testing: Helps testers verify that fields accept valid data and reject invalid data.
TENANTS :
The tenants table stores the basic information of each restaurant or cafe registered on the BookDine platform.
Stores restaurant name, owner name, email, phone, and address.
Maintains a unique tenant ID and URL-friendly slug.
Stores timezone and operating hours.
Tracks whether a restaurant account is active.
Acts as the main reference for tenant-specific data.
Table 2.6 presents data dictionary for tenants.
*Table 2.6: Data dictionary for tenants*

| Field Name | Data Type | Size | Constraints | Description / Example |
| --- | --- | --- | --- | --- |
| tenant_id | UUID | 16 bytes | PRIMARY KEY, DEFAULT gen_random_uuid() | Unique restaurant/tenant ID. Example: 550e8400-e29b-41d4-a716-446655440000 |
| name | VARCHAR | 150 | NOT NULL | Restaurant or cafe name. Example: Cafe Aroma |
| owner_name | VARCHAR | 150 | NOT NULL | Restaurant owner name. Example: Mahek |
| slug | VARCHAR | 150 | UNIQUE, NOT NULL | URL-friendly restaurant identifier. Example: cafe-aroma |
| email | VARCHAR | 255 | UNIQUE, NOT NULL | Restaurant email address. Example: info@cafearoma.com |
| phone | VARCHAR | 20 | UNIQUE, NOT NULL | Restaurant contact number. Example: 9876543210 |
| address | TEXT | Variable | NOT NULL | Restaurant address. Example: Ahmedabad, Gujarat |
| timezone | VARCHAR | 50 | NOT NULL, DEFAULT 'Asia/Kolkata' | Timezone used for restaurant operating and reservation times. |
| opening_time | TIME | 8 bytes | NOT NULL | Daily opening time. Example: 10:00:00 |
| closing_time | TIME | 8 bytes | NOT NULL | Daily closing time. Example: 23:00:00 |
| is_active | BOOLEAN | 1 byte | NOT NULL, DEFAULT TRUE | Tenant status. Example: TRUE/FALSE |
| created_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Record creation date and time. |
| updated_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Last record update date and time. |

USERS:
The users table stores information about users who can access the BookDine system.
Stores user name, email, and phone number.
Connects users to their respective restaurants through tenant_id.
Defines user roles: Super Admin, Owner, Manager, and Staff.
Tracks account activation status.
Supports role-based access control.
Table 2.7 presents data dictionary for users.
*Table 2.7: Data dictionary for users*

| Field Name | Data Type | Size | Constraints | Description / Example |
| --- | --- | --- | --- | --- |
| user_id | UUID | 16 bytes | PRIMARY KEY | User's authentication ID. Example: 550e8400-e29b-41d4-a716-4 |
| tenant_id | UUID | 16 bytes | FOREIGN KEY  ->  tenants.id, NOT NULL | Restaurant/tenant to which the user belongs. |
| first_name | VARCHAR | 50 | NOT NULL | User's first name. Example: Rahul |
| last_name | VARCHAR | 50 | NOT NULL | User's last name. Example: Patel |
| email | VARCHAR | 255 | NOT NULL | User email. Example: rahul@gmail.com |
| phone | VARCHAR | 20 | NOT NULL | User phone number. Example: 9876543210 |
| role | SMALLINT | 2 bytes | NOT NULL, CHECK (role IN (1,2,3,4)) | Restaurant user role. Example: 1 = Super Admin, 2 = Owner, 3 = Manager, 4 = Staff |
| is_active | BOOLEAN | 1 byte | NOT NULL, DEFAULT TRUE | User account status. Example: TRUE/FALSE |
| created_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Record creation date and time. |
| updated_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Last record update date and time. |

TENANT_TABLES :
The tenant_tables table stores the physical table information of each restaurant.
Stores table number and seating capacity.
Connects each table to its restaurant.
Tracks table status, such as Available, Occupied, Reserved, or Inactive.
Records which user created the table.
Helps manage table allocation and reservation availability.
Table 2.8 presents data dictionary for tenant tables.
*Table 2.8: Data dictionary for tenant tables*

| Field Name | Data Type | Size | Constraints | Description / Example |
| --- | --- | --- | --- | --- |
| tenant_table_id | BIGINT | 8 bytes | PRIMARY KEY, IDENTITY | Unique table ID. Example: 101 |
| tenant_id | UUID | 16 bytes | FOREIGN KEY  ->  tenants.id, NOT NULL | Restaurant that owns the table. |
| table_number | VARCHAR | 30 | NOT NULL, UNIQUE (tenant_id, table_number) | Table identification number/name. Example: T-01 |
| capacity | INTEGER | 4 bytes | NOT NULL, CHECK (capacity > 0) | Maximum guests the table can accommodate. Example: 4 |
| is_active | SMALLINT | 2 bytes | [MISSING: reconcile is_active with the status constraint and documented values] | Table status. Example: 1 = Available, 2 = Occupied, 3 = Reserved, 4 = Inactive |
| created_by | UUID | 16 bytes | FOREIGN KEY  ->  users.id, NOT NULL | User who created the table. |
| created_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Record creation date and time. |
| updated_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Last record update date and time. |

PLANS :
The plans table stores the subscription plans offered by BookDine.
Stores plan name, description, and price.
Defines billing cycles, such as monthly and yearly.
Specifies limits for tables, daily reservations, and staff users.
Tracks whether a subscription plan is active.
Helps the platform manage SaaS subscription features and limits.
Table 2.9 presents data dictionary for subscription plans.
*Table 2.9: Data dictionary for subscription plans*

| Field Name | Data Type | Size | Constraints | Description / Example |
| --- | --- | --- | --- | --- |
| plan_id | BIGINT | 8 bytes | PRIMARY KEY, IDENTITY | Unique subscription plan ID. Example: 1 |
| name | VARCHAR | 100 | NOT NULL, UNIQUE | Plan name. Example: Basic |
| description | TEXT | Variable | NULL allowed | Description of the plan. Example: For small cafes |
| price | NUMERIC | 10,2 | NOT NULL, CHECK (price >= 0) | Plan price. Example: 999.00 |
| billing_cycle | VARCHAR | 20 | NOT NULL, CHECK | Billing period. Example: monthly, yearly |
| max_tables | INTEGER | 4 bytes | NOT NULL, CHECK (max_tables > 0) | Maximum tables allowed. Example: 20 |
| max_reservation_per_day | INTEGER | 4 bytes | NOT NULL, CHECK (max_reservation_per_day > 0) | Maximum daily reservations. Example: 100 |
| max_staff_users | INTEGER | 4 bytes | NOT NULL, CHECK (max_staff_users > 0) | Maximum staff users allowed. Example: 5 |
| is_active | BOOLEAN | 1 byte | NOT NULL, DEFAULT TRUE | Plan status. Example: TRUE = Active, FALSE = Inactive |
| created_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Record creation date and time. |
| updated_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Last record update date and time. |

SUBSCRIPTIONS :
The subscriptions table stores subscription information for restaurants using BookDine.
Connects restaurants with their selected subscription plans.
Stores subscription status, provider, and provider subscription ID.
Records subscription start and end dates.
Tracks subscription lifecycle, including active, cancelled, expired, and past-due states.
Helps manage restaurant access based on subscription status.
Table 2.10 presents data dictionary for subscriptions.
*Table 2.10: Data dictionary for subscriptions*

| Field Name | Data Type | Size | Constraints | Description / Example |
| --- | --- | --- | --- | --- |
| subscription_id | UUID | 16 bytes | PRIMARY KEY, DEFAULT gen_random_uuid() | Unique subscription ID. |
| tenant_id | UUID | 16 bytes | FOREIGN KEY  ->  tenants.id, NOT NULL | Restaurant having the subscription. |
| plan_id | BIGINT | 8 bytes | FOREIGN KEY  ->  plans.id, NOT NULL | Plan selected by the restaurant. Example: 1 |
| status | VARCHAR | 20 | NOT NULL, CHECK | Subscription status. Example: active, cancelled, expired, past_due |
| provider | VARCHAR | 30 | NOT NULL | Payment/subscription provider. Example: razorpay |
| provider_subscription_id | VARCHAR | 150 | UNIQUE | Subscription ID generated by provider. |
| start_date | TIMESTAMPTZ | 8 bytes | NOT NULL | Subscription start date and time. |
| end_date | TIMESTAMPTZ | 8 bytes | NULL allowed | Subscription expiry date and time. |
| created_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Record creation date and time. |
| updated_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Last record update date and time. |

RESERVATIONS :
The reservations table stores customer booking information.
Stores customer name, phone number, and email.
Records reservation date, start time, end time, and guest count.
Connects reservations to assigned restaurant tables.
Tracks reservation status and booking source.
Stores customer special requests.
Supports online bookings and walk-in reservations.
Uses the reservation_slot range column for database-level reservation overlap detection, if implemented as designed.
Table 2.11 presents data dictionary for reservations.
*Table 2.11: Data dictionary for reservations*

| Field Name | Data Type | Size | Constraints | Description / Example |
| --- | --- | --- | --- | --- |
| reservation_id | UUID | 16 bytes | PRIMARY KEY, DEFAULT gen_random_uuid() | Unique reservation ID. |
| table_id | BIGINT | 8 bytes | FOREIGN KEY  ->  tenant_tables.id, NOT NULL | Table assigned to the reservation. |
| customer_name | VARCHAR | 150 | NOT NULL | Customer's name. Example: Rahul Patel |
| customer_phone | VARCHAR | 20 | NOT NULL | Customer phone number. Example: 9876543210 |
| customer_email | VARCHAR | 255 | NOT NULL | Customer email. Example: rahul@gmail.com |
| guests | INTEGER | 4 bytes | NOT NULL, CHECK (guests > 0) | Number of guests. Example: 4 |
| reservation_date | DATE | 4 bytes | NOT NULL | Date of reservation. Example: 2026-08-20 |
| start_time | TIME | 8 bytes | NOT NULL | Reservation start time. Example: 19:00:00 |
| end_time | TIME | 8 bytes | NOT NULL, CHECK (end_time > start_time) | Reservation end time. Example: 20:30:00 |
| status | VARCHAR | 20 | NOT NULL, DEFAULT 'pending', CHECK | Reservation status. Example: pending, confirmed, cancelled, completed, no_show |
| source | VARCHAR | 20 | NOT NULL, CHECK | Booking source. Example: online, walk_in |
| special_note | TEXT | Variable | NULL allowed | Customer's special request. Example: Birthday table |
| created_by | UUID | 16 bytes | FOREIGN KEY  ->  users.id, NULL allowed | Staff/user who created the reservation. |
| created_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Record creation date and time. |
| updated_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Last record update date and time. |
| reservation_slot | TSRANGE | Variable | General column | Used for database-level reservation overlap detection. |

PAYMENTS :
The payments table stores payment transactions related to restaurant subscriptions.
Connects payments to restaurants and their subscriptions.
Stores payment amount and currency.
Records payment provider and provider-generated payment ID.
Tracks payment status, such as paid, pending, or failed.
Identifies payment types, such as subscription, upgrade, and renewal.
Records payment completion time.
Table 2.12 presents data dictionary for payments.
*Table 2.12: Data dictionary for payments*

| Field Name | Data Type | Size | Constraints | Description / Example |
| --- | --- | --- | --- | --- |
| payment_id | UUID | 16 bytes | PRIMARY KEY, DEFAULT gen_random_uuid() | Unique payment ID. |
| tenant_id | UUID | 16 bytes | FOREIGN KEY  ->  tenants.id, NOT NULL | Restaurant making the payment. |
| subscription_id | UUID | 16 bytes | FOREIGN KEY  ->  subscriptions.id, NOT NULL | Related subscription. |
| amount | NUMERIC | 10,2 | NOT NULL, CHECK (amount >= 0) | Payment amount. Example: 999.00 |
| currency | VARCHAR | 3 | NOT NULL, DEFAULT 'INR' | Currency code. Example: INR |
| provider | VARCHAR | 30 | NOT NULL | Payment provider. Example: razorpay |
| provider_payment_id | VARCHAR | 150 | UNIQUE | Payment ID generated by the payment provider. |
| status | VARCHAR | 20 | NOT NULL, CHECK | Payment status. Example: paid, pending, failed |
| payment_type | VARCHAR | 30 | NOT NULL, CHECK | Type of payment. Example: subscription, upgrade, renewal |
| paid_at | TIMESTAMPTZ | 8 bytes | NULL allowed | Date and time when payment was completed. |
| created_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Record creation date and time. |
| updated_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Last record update date and time. |

AUDIT_LOGS :
The audit_logs table stores records of important actions performed within the BookDine system.
Records the user and tenant associated with an action.
Stores actions such as CREATE, UPDATE, and DELETE.
Identifies the type and ID of the affected database record.
Stores previous and updated values using JSONB.
Records when each action occurred.
Helps with activity tracking, troubleshooting, and accountability.
Table 2.13 presents data dictionary for audit logs.
*Table 2.13: Data dictionary for audit logs*

| Field Name | Data Type | Size | Constraints | Description / Example |
| --- | --- | --- | --- | --- |
| audit_log_id | BIGINT | 8 bytes | PRIMARY KEY, IDENTITY | Unique audit log ID. |
| tenant_id | UUID | 16 bytes | FOREIGN KEY  ->  tenants.id, NOT NULL | Tenant associated with the action. |
| user_id | UUID | 16 bytes | FOREIGN KEY  ->  users.id, NOT NULL | User who performed the action. |
| action | VARCHAR | 20 | NOT NULL, CHECK | Action performed. Example: CREATE, UPDATE, DELETE |
| entity_type | VARCHAR | 50 | NOT NULL | Type of affected entity. Example: reservation |
| entity_id_uuid | UUID | 16 bytes | NULL allowed | ID of the affected record when its primary key uses UUID. |
| entity_id_bigint | BIGINT | 8 bytes | NULL allowed | ID of the affected record when its primary key uses BIGINT. |
| old_values | JSONB | Variable | NULL allowed | Previous values before modification. Example: {"status":"pending"} |
| new_values | JSONB | Variable | NULL allowed | New values after modification. Example: {"status":"confirmed"} |
| created_at | TIMESTAMPTZ | 8 bytes | NOT NULL, DEFAULT now() | Date and time when the action was logged. |


## 2.7 Input and Output Design

Introduction
Input and Output Design is an important part of the BookDine system. It describes how users enter information into the application and how the system processes and displays the required information.
The BookDine web application provides user-friendly interfaces for customers, restaurant owners, managers, staff and platform administrators. The input screens allow users to enter details, select options, submit reservations and manage restaurant activities. The output screens display processed information such as reservation details, booking confirmations, dashboard summaries, analytics and management records.
The main purpose of Input/Output Design is to make the application easy to use, provide accurate information, reduce input errors and present results in an organized manner.
Input Design
Input Design describes the screens and forms through which users provide information to the BookDine system.
The application accepts different types of input, including:
Registration and login details.
Restaurant information and operating hours.
Table capacity and table status.
Staff details and account information.
Customer name, phone number and email address.
Reservation date, time and number of guests.
OTP verification details.
Subscription and management information.
The system validates the entered information before processing it. This helps prevent incomplete or invalid data from being submitted.
Output Design
Output Design describes how the system presents processed information to users.
BookDine generates different outputs according to user activities and permissions, including:
Restaurant dashboard and reservation summaries.
Available tables and reservation records.
Successful booking confirmation.
Reservation management information.
Analytics and business reports.
Notifications and audit records.
Subscription and billing information.
Platform administration records.
The output screens use tables, cards, status indicators, forms and notifications to present information clearly.
Public Website And Restaurant Registration
Home Screen
Displays the BookDine landing page, introducing the restaurant reservation platform and providing navigation options for users to explore its services and begin using the system.
Figure 2.14 shows the home screen.

![figure-2-14.png](BookDine_Report_Final_assets/figure-2-14.png)

*Figure 2.14: Home screen*
Subscription Plans Page
Displays the available subscription plans, their pricing and features for restaurants interested in using BookDine.
Figure 2.15 shows the subscription plans page.

![figure-2-15.png](BookDine_Report_Final_assets/figure-2-15.png)

*Figure 2.15: Subscription plans page*
Restaurant Registration Page
Allows restaurant owners to enter their restaurant and account details to register on the BookDine platform.
Figure 2.16 shows the restaurant registration page.

![figure-2-16.png](BookDine_Report_Final_assets/figure-2-16.png)

*Figure 2.16: Restaurant registration page*
Restaurant Login Page
Provides a login interface for authorized restaurant users to access their accounts using registered credentials.
Figure 2.17 shows the restaurant login page.

![figure-2-17.png](BookDine_Report_Final_assets/figure-2-17.png)

*Figure 2.17: Restaurant login page*
Restaurant Dashboard and Management
Restaurant Dashboard
Displays an overview of restaurant operations, including reservation statistics, booking summaries and important updates.
Figure 2.18 shows the restaurant dashboard.

![figure-2-18.png](BookDine_Report_Final_assets/figure-2-18.png)

*Figure 2.18: Restaurant dashboard*
Reservation Management Page
Displays reservation records with customer details, booking dates, time slots, assigned tables and reservation statuses.
Figure 2.19 shows the reservation management page.

![figure-2-19.png](BookDine_Report_Final_assets/figure-2-19.png)

*Figure 2.19: Reservation management page*
Create Reservation Form
Provides a form for entering customer and reservation information, selecting booking details and creating a restaurant reservation.
Figure 2.20 shows the create reservation form.

![figure-2-20.png](BookDine_Report_Final_assets/figure-2-20.png)

*Figure 2.20: Create reservation form*
Table Management Page
Displays restaurant tables with their seating capacities and current statuses, allowing authorized users to manage tables.
Figure 2.21 shows the table management page.

![figure-2-21.png](BookDine_Report_Final_assets/figure-2-21.png)

*Figure 2.21: Table management page*
Add Table Form
Provides a form to enter table information, including table identification, seating capacity and status, to add a new table.
Figure 2.22 shows the add table form.

![figure-2-22.png](BookDine_Report_Final_assets/figure-2-22.png)

*Figure 2.22: Add table form*
Staff Management Page
Displays registered restaurant staff members, their account details and assigned roles.
Figure 2.23 shows the staff management page.

![figure-2-23.png](BookDine_Report_Final_assets/figure-2-23.png)

*Figure 2.23: Staff management page*
Add Staff Form
Allows authorized users to enter staff details and create a new staff account with an appropriate role.
Figure 2.24 shows the add staff form.

![figure-2-24.png](BookDine_Report_Final_assets/figure-2-24.png)

*Figure 2.24: Add staff form*
Restaurant Settings Page
Allows restaurant owners to configure restaurant information, operating hours and other business settings.
Figure 2.25 shows the restaurant settings page.

![figure-2-25.png](BookDine_Report_Final_assets/figure-2-25.png)

*Figure 2.25: Restaurant settings page*
Analytics and Reports Page
Presents reservation statistics and restaurant performance information to help owners monitor business activities.
Figure 2.26 shows the analytics and reports page.

![figure-2-26.png](BookDine_Report_Final_assets/figure-2-26.png)

*Figure 2.26: Analytics and reports page*
Restaurant Subscription Page
Displays the restaurant's current subscription plan, status, features and related usage information.
Figure 2.27 shows the restaurant subscription page.

![figure-2-27.png](BookDine_Report_Final_assets/figure-2-27.png)

*Figure 2.27: Restaurant subscription page*
Notification Panel
Displays reservation-related and system notifications, helping restaurant users view important updates.
Figure 2.28 shows the notification panel.

![figure-2-28.png](BookDine_Report_Final_assets/figure-2-28.png)

*Figure 2.28: Notification panel*
Restaurant Audit Logs
Displays recorded restaurant activities, allowing authorized users to review important operations and system actions.
Figure 2.29 shows the restaurant audit logs.

![figure-2-29.png](BookDine_Report_Final_assets/figure-2-29.png)

*Figure 2.29: Restaurant audit logs*
Customer Booking and Reservation Process
Customer Table Booking Page
Allows customers to select a reservation date, time slot and number of guests, and enter their contact information to book a table.
Figure 2.30 shows the customer table booking page.

![figure-2-30.png](BookDine_Report_Final_assets/figure-2-30.png)

*Figure 2.30: Customer table booking page*
Booking Confirmation Page
Displays a successful reservation message along with the customer's booking details after completing the booking process.
Figure 2.31 shows the reservation confirmation page.

![figure-2-31.png](BookDine_Report_Final_assets/figure-2-31.png)

*Figure 2.31: Reservation confirmation page*
Manage Reservation Page
Allows customers to access an existing reservation by entering the required booking reference and contact information.
Figure 2.32 shows the manage reservation page.

![figure-2-32.png](BookDine_Report_Final_assets/figure-2-32.png)

*Figure 2.32: Manage reservation page*
Reservation Validation Message
Displays a validation message when the entered reservation information cannot be verified, helping customers correct their details.
Figure 2.33 shows the reservation validation message.

![figure-2-33.png](BookDine_Report_Final_assets/figure-2-33.png)

*Figure 2.33: Reservation validation message*
Super Admin - Platform Administration
Super Admin Login Page
Provides a separate login interface for the Super Admin to access platform-level administration features.
Figure 2.34 shows the super admin login page.

![figure-2-34.png](BookDine_Report_Final_assets/figure-2-34.png)

*Figure 2.34: Super Admin login page*
Super Admin Dashboard
Displays an overview of platform activities, including restaurant, user and reservation statistics.
Figure 2.35 shows the super admin dashboard.

![figure-2-35.png](BookDine_Report_Final_assets/figure-2-35.png)

*Figure 2.35: Super Admin dashboard*
Super Admin Notification Panel
Displays platform-related notifications and important administrative updates.
Figure 2.36 shows the super admin notification panel.

![figure-2-36.png](BookDine_Report_Final_assets/figure-2-36.png)

*Figure 2.36: Super Admin notification panel*
Restaurant Management Page
Displays registered restaurants and their information, allowing the Super Admin to monitor restaurant accounts.
Figure 2.37 shows the restaurant management page.

![figure-2-37.png](BookDine_Report_Final_assets/figure-2-37.png)

*Figure 2.37: Restaurant management page*
User Management Page
Displays user records and related information for monitoring users registered on the platform.
Figure 2.38 shows the user management page.

![figure-2-38.png](BookDine_Report_Final_assets/figure-2-38.png)

*Figure 2.38: User management page*
Platform Reservation Management
Displays reservation records across restaurants, allowing the Super Admin to monitor platform-wide bookings.
Figure 2.39 shows the platform reservation management.

![figure-2-39.png](BookDine_Report_Final_assets/figure-2-39.png)

*Figure 2.39: Platform reservation management*
Platform Activity Page
Displays recorded platform activities and important administrative actions.
Figure 2.40 shows the platform activity page.

![figure-2-40.png](BookDine_Report_Final_assets/figure-2-40.png)

*Figure 2.40: Platform activity page*
Platform Audit Page
Displays detailed audit records with filtering options to review activities performed across the platform.
Figure 2.41 shows the platform audit page.

![figure-2-41.png](BookDine_Report_Final_assets/figure-2-41.png)

*Figure 2.41: Platform audit page*
Platform Subscription Management
Displays restaurant subscription records, including selected plans, subscription status and usage information.
Figure 2.42 shows the platform subscription management.

![figure-2-42.png](BookDine_Report_Final_assets/figure-2-42.png)

*Figure 2.42: Platform subscription management*
Billing Management Page
Displays billing-related information and payment summaries for monitoring subscription payment activities.
Figure 2.43 shows the billing management page.

![figure-2-43.png](BookDine_Report_Final_assets/figure-2-43.png)

*Figure 2.43: Billing management page*
Subscription Plan Management
Displays available subscription plans and their associated features and limits for platform administration.
Figure 2.44 shows the subscription plan management page.

![figure-2-44.png](BookDine_Report_Final_assets/figure-2-44.png)

*Figure 2.44: Subscription plan management page*

# 3 Results and Testing

The supplied report contains planned test cases but no completed test results or measured system outcomes.
[MISSING: Add executed test results, observations, sample sizes, and supporting figures or tables. Do not report a test as passed until it has been run.]
What is Software Testing ?
Software testing is the process of checking an application to identify errors and verify that it works according to the specified requirements.
Why Do We Perform Testing ?
To identify and correct errors before the system is used.
To verify that all modules work according to requirements.
To check the reliability, security, and functionality of the application.
To improve the overall quality of the system.
What is a Test Case ?
A test case is a set of conditions, inputs, and steps used to verify a particular function of an application. It includes the expected result and actual result to determine whether the test has passed or failed.
Test Case Format Used in This Report
Table 2.14 presents test case format.
*Table 2.14: Test case format*

| Field | Description |
| --- | --- |
| Test Case ID | Unique identification number for each test case. |
| Purpose | Functionality or feature being tested. |
| Test Environment | Device, browser, and application environment used for testing. |
| Prerequisites | Conditions required before executing the test. |
| Test Procedure | Steps followed to perform the test. |
| Test Data | Input values used during testing. |
| Expected Result | Result expected from the system. |
| Actual Result | Result obtained after executing the test. |
| Verdict (Pass/Fail) | Indicates whether the test passed or failed. |
| Comment | Additional remarks about the test. |

Types of Testing
Table 2.15 presents testing types and examples.
*Table 2.15: Testing types and examples*

| Type of Testing | Description | Example in BookDine |
| --- | --- | --- |
| Unit Testing | Tests individual functions or components. | Checking table availability calculation. |
| Integration Testing | Checks whether different modules work together. | Testing reservation creation with Supabase database operations. |
| System Testing | Tests the complete application. | Testing the complete reservation process. |
| Functional (Black Box) Testing | Checks application outputs for given inputs without examining source code. | Testing login, OTP verification, and table booking. |
| White Box Testing | Examines internal code, logic, and execution paths. | Checking reservation conflict prevention logic. |
| Regression Testing | Repeats previous tests after changes to ensure existing features still work. | Retesting reservation management after a backend update. |
| User Acceptance Testing (UAT) | Checks whether the system meets the requirements of its intended users. | Restaurant owners and staff evaluating the reservation management features. |

Test Cases
TC-001: Valid User Login
Table 2.16 presents test case tc-001: valid user login.
*Table 2.16: Test case TC-001: valid user login*

| Field | Description |
| --- | --- |
| Test Case ID | TC-001 |
| Purpose | Verify that a registered user can successfully log in using valid credentials. |
| Test Created By | Project Team |
| Test Environment | OS: Windows 10/11; browser: Google Chrome; environment: BookDine test environment. |
| Prerequisites | User account exists and is active.<br>User is on the login page.<br>Internet connection is available. |
| Test Procedure | Enter a valid email address.<br>Enter the correct password.<br>Click the Login button. |
| Test Data | [MISSING: enter authorized test email and password] |
| Expected Result | The system should authenticate the user and redirect them to the appropriate dashboard. |
| Actual Result | [MISSING: run the test and record the observed result] |
| Verdict: Pass/Fail | Pending |
| Comment | Verify that the correct dashboard appears according to the user's role. |

TC-002: Invalid User Login
Table 2.17 presents test case tc-002: invalid user login.
*Table 2.17: Test case TC-002: invalid user login*

| Field | Description |
| --- | --- |
| Test Case ID | TC-002 |
| Purpose | Verify that the system rejects invalid login credentials. |
| Test Created By | Project Team |
| Test Environment | OS: Windows 10/11; browser: Google Chrome; environment: BookDine test environment. |
| Prerequisites | The user is on the login page, and internet access is available. |
| Test Procedure | Enter an invalid email address or password and submit the login form. |
| Test Data | [MISSING: enter invalid test credentials approved for the test environment] |
| Expected Result | The system rejects the login attempt, keeps the user out of the dashboard, and displays an appropriate error message. |
| Actual Result | [MISSING: run the test and record the observed result] |
| Verdict: Pass/Fail | Pending execution |
| Comment | Verify that the login is rejected and no dashboard is shown. |

Test Case 3: Automatic Table Assignment
Table 2.18 presents test case tc-003: automatic table assignment.
*Table 2.18: Test case TC-003: automatic table assignment*

| Field | Description |
| --- | --- |
| Test Case ID | TC-003 |
| Purpose | Automatic Table Assignment |
| Test Created By | Project Team |
| Test Environment | Google Chrome, React.js, Node.js, PostgreSQL (Supabase) |
| Prerequisites | Tables with different seating capacities are configured. |
| Test Procedure | Enter the guest count, select a date and time slot, and submit the reservation. |
| Test Data | Guest count: 4; suitable table available. |
| Expected Result | The system assigns an available table with suitable seating capacity. |
| Actual Result | [MISSING: execute the test and record the result] |
| Verdict: Pass/Fail | [MISSING: execute the test and record the result] |
| Comment | Verifies automatic table assignment. |

Test Case 4: Prevention of Double Booking
Table 2.19 presents test case tc-004: prevention of overlapping reservations.
*Table 2.19: Test case TC-004: prevention of overlapping reservations*

| Field | Description |
| --- | --- |
| Test Case ID | TC-004 |
| Purpose | Prevent Conflicting Reservations |
| Test Created By | Project Team |
| Test Environment | Google Chrome, React.js, Node.js, PostgreSQL (Supabase) |
| Prerequisites | A table already has a confirmed reservation for a particular time slot. |
| Test Procedure | Attempt to reserve the same table during an overlapping time slot. |
| Test Data | Already-booked table, same date, and overlapping time slot. |
| Expected Result | The system prevents the conflicting reservation and displays an appropriate message. |
| Actual Result | [MISSING: execute the test and record the result] |
| Verdict: Pass/Fail | [MISSING: execute the test and record the result] |
| Comment | Verifies prevention of double booking. |


# 4 Discussion and Future Work

The documented design addresses the stated objectives through online reservations, availability checks, table assignment, phone verification, role-based access, and subscription management. The report does not provide implementation evidence or executed test results to establish that these objectives have been achieved.
[MISSING: Discuss observed results, limitations, and comparisons with the objectives or related work after evidence is available. Performance, security, tenant isolation, and reliability claims require test or audit evidence.]
BookDine provides essential features for restaurant table reservations and management. However, the system can be further improved to meet the changing requirements of restaurants and customers. Future enhancements will focus on automating subscription operations, improving restaurant management, expanding accessibility, and strengthening system reliability.
The following enhancements can be considered for future development:
Automated Billing and Subscription Renewal
Implement automatic subscription renewals and payment reminders before subscription expiry.
Automatically update subscription status after successful or failed payments.
Notify restaurant owners about expired or overdue subscriptions.
Invoice Generation and Payment Reconciliation
Generate downloadable PDF invoices and payment receipts.
Maintain payment history and transaction summaries for each restaurant.
Reconcile Razorpay transactions with BookDine payment records.
Visual Restaurant Floor Plan
Provide a graphical layout of the restaurant.
Allow owners to arrange tables visually and monitor their availability.
Display table occupancy to help staff manage seating efficiently.
Table Combination and Flexible Seating
Allow restaurants to combine multiple tables for larger groups.
Check whether selected tables can accommodate the required number of guests.
Prevent overlapping reservations involving combined tables.
Multi-Location Restaurant Management
Support restaurant businesses operating across multiple branches.
Allow owners to manage different locations through one account.
Maintain separate tables, staff, reservations, and operating hours for each branch.
Android and iOS Mobile Applications
Develop dedicated mobile applications for restaurant owners, managers, and staff.
Allow staff to manage reservations and table assignments using mobile devices.
Enable customers to manage bookings and receive mobile notifications.
Third-Party Integrations
Integrate WhatsApp for reservation confirmations and reminders.
Support additional communication services and restaurant management tools.
Provide APIs to connect BookDine with external applications.
Advanced Analytics and Business Reports
Generate detailed reports on reservations, cancellations, and no-shows.
Identify peak booking hours and customer booking patterns.
Introduce demand forecasting to help restaurants plan staffing and table availability.
Online Waiting List and Queue Management
Allow customers to join a waiting list when no tables are available.
Display estimated waiting times and notify customers when suitable tables become available.
Help restaurants manage walk-in customers during busy periods.
Production Readiness, Monitoring and Security
Introduce application health monitoring and error alerts.
Perform load testing to evaluate performance during peak booking periods.
Implement regular database backups and recovery procedures.
Verify database security policies and tenant-level data isolation before production deployment.

# 5 Conclusion

BookDine is a multi-tenant SaaS-based table reservation and restaurant management system designed to simplify reservation operations for cafes and restaurants. It provides a centralized platform for managing restaurant information, tables, reservations, staff, and subscription plans.
The system allows customers to make reservations through an online booking interface without creating an account. Phone OTP verification helps verify customer contact details, while table availability checks and reservation conflict prevention help reduce double bookings.
BookDine also provides role-based access for Super Admins, restaurant owners, managers, and staff. Its subscription management features allow restaurants to access the platform according to their selected plans.
The system uses React and Tailwind CSS for the frontend, Node.js for backend operations, and Supabase PostgreSQL for database management. Supabase Auth, Upstash Redis, Twilio Verify, and Razorpay support authentication, OTP handling, and subscription payment operations. [1]-[9]
Overall, BookDine aims to reduce manual reservation work, improve table utilization, simplify restaurant operations, and provide a reliable reservation management solution. Future enhancements such as mobile applications, automated subscription renewals, visual floor plans, and advanced analytics can further extend its capabilities.

# 6 References

The following documentation, technical resources, and official websites were referred to during the design and development of the BookDine system.
[1] React Documentation, "React - A JavaScript Library for Building User Interfaces." [Online]. Available: https://react.dev/. [Accessed: [MISSING: access date]].
[2] Tailwind CSS Documentation, "Tailwind CSS - Utility-First CSS Framework." [Online]. Available: https://tailwindcss.com/docs. [Accessed: [MISSING: access date]].
[3] Node.js Documentation, "Node.js - JavaScript Runtime Environment." [Online]. Available: https://nodejs.org/docs/. [Accessed: [MISSING: access date]].
[4] Express.js Documentation, "Express - Node.js Web Application Framework." [Online]. Available: https://expressjs.com/. [Accessed: [MISSING: access date]].
[5] PostgreSQL Documentation, "PostgreSQL Official Documentation." [Online]. Available: https://www.postgresql.org/docs/. [Accessed: [MISSING: access date]].
[6] Supabase Documentation, "PostgreSQL Database, Authentication, and Backend Services." [Online]. Available: https://supabase.com/docs. [Accessed: [MISSING: access date]].
[7] Upstash Documentation, "Upstash Redis - Serverless Redis Database and Caching." [Online]. Available: https://upstash.com/docs/redis. [Accessed: [MISSING: access date]].
[8] Twilio Documentation, "Twilio Verify - Phone Number Verification and OTP Services." [Online]. Available: https://www.twilio.com/docs/verify. [Accessed: [MISSING: access date]].
[9] Razorpay Documentation, "Payment Gateway and Payment Integration Documentation." [Online]. Available: https://razorpay.com/docs/. [Accessed: [MISSING: access date]].

# 7 Appendices

[MISSING: Add source code, raw test data, and supplementary diagrams if required by the institution.]