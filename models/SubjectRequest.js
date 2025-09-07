'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class SubjectRequest extends Model {
    static associate(models) {
      SubjectRequest.belongsTo(models.User, {
        foreignKey: 'userId',
        as: 'user'
      });
      SubjectRequest.belongsTo(models.Group, {
        foreignKey: 'groupId',
        as: 'group'
      });
    }
  }
  SubjectRequest.init({
    name: {
      type: DataTypes.STRING,
      allowNull: false
    },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'Users',
        key: 'id'
      }
    },
    groupId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'Groups',
        key: 'id'
      }
    },
    status: {
      type: DataTypes.ENUM('pending', 'approved', 'rejected'),
      defaultValue: 'pending'
    },
    processedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'Users',
        key: 'id'
      }
    }
  }, {
    sequelize,
    modelName: 'SubjectRequest',
  });
  return SubjectRequest;
};